var database = require("../database/config");
var configuracaoModel = require("./configuracaoModel");

// Períodos aceitos pela tela (em segundos) e tamanho do "balde" de tempo usado nos gráficos
var PERIODOS = {
    "rt":  { segundos: 300,     balde: 10,    pontos: 30 },   // tempo real: últimos 5 min, atualiza a cada 5 s
    "1h":  { segundos: 3600,    balde: 300,   pontos: 12 },
    "6h":  { segundos: 21600,   balde: 1800,  pontos: 12 },
    "24h": { segundos: 86400,   balde: 3600,  pontos: 24 },
    "7d":  { segundos: 604800,  balde: 21600, pontos: 28 },
    "30d": { segundos: 2592000, balde: 86400, pontos: 30 }
};

var PERIODO_PADRAO = "24h";

function obterPeriodo(chave) {
    return PERIODOS[chave] || PERIODOS[PERIODO_PADRAO];
}

// JOINs reutilizados para filtrar somente máquinas ativas da empresa
var JOIN_EMPRESA = `
    JOIN eta e ON m.fk_eta = e.id
    JOIN cco c ON e.fk_cco = c.id
`;

var FILTRO_EMPRESA = `
    c.fk_empresa = ?
    AND m.ativo = 1
    AND c.ativo = 1
`;

// o processo ocioso do sistema não é consumo real e distorceria o mapa de calor
var PROCESSOS_IGNORADOS = `('System Idle Process', 'Idle')`;

var STATUS_OFFLINE = `('desconectada', 'inativa', 'offline')`;

// ---------------------------------------------------------------------------
// Mediana (MySQL 8+, funções de janela). O MySQL não tem MEDIAN(): ordenamos os
// valores de cada grupo e ficamos com a linha do meio (ou com as duas do meio,
// quando a quantidade é par, tirando a média delas).
// ---------------------------------------------------------------------------

// `origem` é um SELECT que devolve as colunas de `grupos` e a coluna `valor`
function sqlMediana(origem, grupos, valor) {
    var colunasO = grupos.map(function (g) { return "o." + g; }).join(", ");
    var colunasY = grupos.map(function (g) { return "y." + g; }).join(", ");

    return `
        SELECT ${colunasY}, AVG(y.${valor}) AS mediana
        FROM (
            SELECT
                ${colunasO},
                o.${valor},
                ROW_NUMBER() OVER (PARTITION BY ${colunasO} ORDER BY o.${valor}) AS rn,
                COUNT(*) OVER (PARTITION BY ${colunasO}) AS cnt
            FROM (${origem}) o
        ) y
        WHERE y.rn IN (FLOOR((y.cnt + 1) / 2), CEIL((y.cnt + 1) / 2))
        GROUP BY ${colunasY}
    `;
}

// Mediana por processo/máquina considerando os instantes em que o processo NÃO apareceu
// como valor 0 (a mediana é do período todo, não só dos momentos em que ele estava ativo).
// `origem` devolve: fk_maquina, nome, cpu_pct, ram_mb, ram_pct, qtd_instancias e snaps
// (quantidade de capturas da máquina no período).
function sqlMedianaProcessos(origem) {
    function meio(rank, coluna) {
        return `SUM((CASE WHEN w.${rank} + w.zeros = w.meio1 THEN w.${coluna} ELSE 0 END
                  + CASE WHEN w.${rank} + w.zeros = w.meio2 THEN w.${coluna} ELSE 0 END) / 2)`;
    }

    return `
        SELECT
            w.fk_maquina,
            w.nome,
            ${meio("rn_cpu", "cpu_pct")} AS cpu,
            ${meio("rn_ram_mb", "ram_mb")} AS ram_mb,
            ${meio("rn_ram_pct", "ram_pct")} AS ram_pct,
            ${meio("rn_inst", "qtd_instancias")} AS instancias
        FROM (
            SELECT
                o.fk_maquina, o.nome, o.cpu_pct, o.ram_mb, o.ram_pct, o.qtd_instancias,
                o.snaps - COUNT(*) OVER (PARTITION BY o.fk_maquina, o.nome) AS zeros,
                FLOOR((o.snaps + 1) / 2) AS meio1,
                CEIL((o.snaps + 1) / 2) AS meio2,
                ROW_NUMBER() OVER (PARTITION BY o.fk_maquina, o.nome ORDER BY o.cpu_pct) AS rn_cpu,
                ROW_NUMBER() OVER (PARTITION BY o.fk_maquina, o.nome ORDER BY o.ram_mb) AS rn_ram_mb,
                ROW_NUMBER() OVER (PARTITION BY o.fk_maquina, o.nome ORDER BY o.ram_pct) AS rn_ram_pct,
                ROW_NUMBER() OVER (PARTITION BY o.fk_maquina, o.nome ORDER BY o.qtd_instancias) AS rn_inst
            FROM (${origem}) o
        ) w
        GROUP BY w.fk_maquina, w.nome
    `;
}

// Cache curto em memória: a mediana exige ordenar muitas leituras, então evitamos
// refazer a mesma consulta quando vários gestores abrem a tela ao mesmo tempo.
var TTL_CACHE_MS = { rt: 3000, "1h": 10000, "6h": 20000, "24h": 30000, "7d": 120000, "30d": 300000 };
var cacheConsultas = {};

function comCache(nome, idEmpresa, chavePeriodo, produzir) {
    var chave = nome + "|" + idEmpresa + "|" + chavePeriodo;
    var agora = Date.now();
    var item = cacheConsultas[chave];

    if (item && item.expira > agora) return item.promessa;

    var promessa = produzir();
    cacheConsultas[chave] = { expira: agora + (TTL_CACHE_MS[chavePeriodo] || 10000), promessa: promessa };

    // consulta que falhou não fica guardada
    promessa.catch(function () {
        if (cacheConsultas[chave] && cacheConsultas[chave].promessa === promessa) delete cacheConsultas[chave];
    });

    var chaves = Object.keys(cacheConsultas);
    if (chaves.length > 300) {
        chaves.forEach(function (k) {
            if (cacheConsultas[k].expira <= agora) delete cacheConsultas[k];
        });
    }

    return promessa;
}

// Totais de processos por máquina e captura (base das medianas de "processos ativos")
function origemTotaisProcessos() {
    return `
        SELECT p.fk_maquina, p.data_hora, SUM(p.qtd_instancias) AS total
        FROM processo_captura p
        JOIN maquina m ON p.fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND p.data_hora >= NOW() - INTERVAL ? SECOND
          AND p.data_hora <  NOW() - INTERVAL ? SECOND
        GROUP BY p.fk_maquina, p.data_hora
    `;
}

// KPIs: mediana de CPU/RAM (período atual x anterior), processos ativos e máquinas monitoradas
function buscarKpis(idEmpresa, chavePeriodo) {
    return comCache("kpis", idEmpresa, chavePeriodo, function () {
        return calcularKpis(idEmpresa, chavePeriodo);
    });
}

function calcularKpis(idEmpresa, chavePeriodo) {
    var periodo = obterPeriodo(chavePeriodo);
    var p = periodo.segundos;

    // mediana das leituras de cada componente, separada em janela atual (1) e anterior (0)
    var origemUso = `
        SELECT
            UPPER(tc.tipo) AS tipo,
            (l.data_hora >= NOW() - INTERVAL ? SECOND) AS janela,
            l.valor AS valor
        FROM leitura l
        JOIN componente comp ON l.configuracao_fk_componente = comp.id
        JOIN tipo_componente tc ON comp.fk_tipoComponente = tc.id
        JOIN maquina m ON l.configuracao_fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND UPPER(tc.tipo) IN ('CPU', 'RAM')
          AND l.data_hora >= NOW() - INTERVAL ? SECOND
    `;

    var sqlUso = `
        SELECT
            MAX(CASE WHEN t.tipo = 'CPU' AND t.janela = 1 THEN t.mediana END) AS cpu_atual,
            MAX(CASE WHEN t.tipo = 'CPU' AND t.janela = 0 THEN t.mediana END) AS cpu_anterior,
            MAX(CASE WHEN t.tipo = 'RAM' AND t.janela = 1 THEN t.mediana END) AS ram_atual,
            MAX(CASE WHEN t.tipo = 'RAM' AND t.janela = 0 THEN t.mediana END) AS ram_anterior
        FROM (${sqlMediana(origemUso, ["tipo", "janela"], "valor")}) t;
    `;

    var sqlProcessosAgora = `
        SELECT COALESCE(SUM(t.total), 0) AS total
        FROM (
            SELECT p.fk_maquina, SUM(p.qtd_instancias) AS total
            FROM processo_captura p
            JOIN (
                SELECT fk_maquina, MAX(data_hora) AS ultima
                FROM processo_captura
                WHERE data_hora >= NOW() - INTERVAL 15 MINUTE
                GROUP BY fk_maquina
            ) u ON u.fk_maquina = p.fk_maquina AND u.ultima = p.data_hora
            JOIN maquina m ON p.fk_maquina = m.id
            ${JOIN_EMPRESA}
            WHERE ${FILTRO_EMPRESA}
            GROUP BY p.fk_maquina
        ) t;
    `;

    // mediana (por máquina) da quantidade de processos numa janela de tempo; depois soma as máquinas
    var sqlProcessosMediana = `
        SELECT COALESCE(SUM(t.mediana), 0) AS mediana
        FROM (${sqlMediana(origemTotaisProcessos(), ["fk_maquina"], "total")}) t;
    `;

    var sqlMaquinas = `
        SELECT COUNT(DISTINCT m.id) AS total
        FROM maquina m
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA};
    `;

    var sqlAgora = `
        SELECT
            DATE_FORMAT(NOW(), '%d/%m/%Y') AS data,
            DATE_FORMAT(NOW(), '%H:%i:%s') AS hora;
    `;

    return Promise.all([
        database.executar(sqlUso, [p, idEmpresa, p * 2]),
        database.executar(sqlProcessosAgora, [idEmpresa]),
        database.executar(sqlProcessosMediana, [idEmpresa, p, 0]),
        database.executar(sqlProcessosMediana, [idEmpresa, p * 2, p]),
        database.executar(sqlMaquinas, [idEmpresa]),
        database.executar(sqlAgora)
    ]).then(function (r) {
        var uso = r[0][0] || {};
        return {
            cpu_atual: uso.cpu_atual,
            cpu_anterior: uso.cpu_anterior,
            ram_atual: uso.ram_atual,
            ram_anterior: uso.ram_anterior,
            processos_ativos: Number(r[1][0].total) || 0,
            processos_mediana_atual: Number(r[2][0].mediana) || 0,
            processos_mediana_anterior: Number(r[3][0].mediana) || 0,
            maquinas_monitoradas: Number(r[4][0].total) || 0,
            atualizado_data: r[5][0].data,
            atualizado_hora: r[5][0].hora
        };
    });
}

// Consumo por processo (agrupado pelo nome) no período: mediana de cada máquina, somada entre as máquinas
function buscarProcessos(idEmpresa, chavePeriodo) {
    return comCache("processos", idEmpresa, chavePeriodo, function () {
        return calcularProcessos(idEmpresa, chavePeriodo);
    });
}

function calcularProcessos(idEmpresa, chavePeriodo) {
    var periodo = obterPeriodo(chavePeriodo);

    var origem = `
        SELECT
            p.fk_maquina, p.nome, p.cpu_pct, p.ram_mb, p.ram_pct, p.qtd_instancias, s.snaps AS snaps
        FROM processo_captura p
        JOIN (
            SELECT fk_maquina, COUNT(DISTINCT data_hora) AS snaps
            FROM processo_captura
            WHERE data_hora >= NOW() - INTERVAL ? SECOND
            GROUP BY fk_maquina
        ) s ON s.fk_maquina = p.fk_maquina
        JOIN maquina m ON p.fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND p.nome NOT IN ${PROCESSOS_IGNORADOS}
          AND p.data_hora >= NOW() - INTERVAL ? SECOND
    `;

    var sql = `
        SELECT
            d.nome,
            SUM(d.cpu) AS cpu,
            SUM(d.ram_mb) AS ram_mb,
            SUM(d.ram_pct) AS ram_pct,
            SUM(d.instancias) AS instancias,
            COUNT(DISTINCT d.fk_maquina) AS maquinas
        FROM (${sqlMedianaProcessos(origem)}) d
        GROUP BY d.nome
        ORDER BY cpu DESC
        LIMIT 300;
    `;

    return database.executar(sql, [periodo.segundos, idEmpresa, periodo.segundos]);
}

// Série temporal (mediana de CPU, RAM e quantidade de processos por intervalo) para o gráfico e os mini-gráficos
function buscarSerie(idEmpresa, chavePeriodo) {
    return comCache("serie", idEmpresa, chavePeriodo, function () {
        return calcularSerie(idEmpresa, chavePeriodo);
    });
}

function calcularSerie(idEmpresa, chavePeriodo) {
    var periodo = obterPeriodo(chavePeriodo);
    var balde = periodo.balde;
    var segundosJanela = periodo.pontos * balde;

    var origemUso = `
        SELECT
            FLOOR(TIMESTAMPDIFF(SECOND, '1970-01-01', l.data_hora) / ?) * ? AS balde,
            UPPER(tc.tipo) AS tipo,
            l.valor AS valor
        FROM leitura l
        JOIN componente comp ON l.configuracao_fk_componente = comp.id
        JOIN tipo_componente tc ON comp.fk_tipoComponente = tc.id
        JOIN maquina m ON l.configuracao_fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND UPPER(tc.tipo) IN ('CPU', 'RAM')
          AND l.data_hora >= NOW() - INTERVAL ? SECOND
    `;

    var sqlUso = `
        SELECT
            t.balde,
            MAX(CASE WHEN t.tipo = 'CPU' THEN t.mediana END) AS cpu,
            MAX(CASE WHEN t.tipo = 'RAM' THEN t.mediana END) AS ram
        FROM (${sqlMediana(origemUso, ["balde", "tipo"], "valor")}) t
        GROUP BY t.balde
        ORDER BY t.balde ASC;
    `;

    // por máquina e intervalo: mediana do total de processos; depois soma as máquinas
    var origemProcessos = `
        SELECT
            p.fk_maquina,
            FLOOR(TIMESTAMPDIFF(SECOND, '1970-01-01', p.data_hora) / ?) * ? AS balde,
            SUM(p.qtd_instancias) AS total
        FROM processo_captura p
        JOIN maquina m ON p.fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND p.data_hora >= NOW() - INTERVAL ? SECOND
        GROUP BY p.fk_maquina, p.data_hora, 2
    `;

    var sqlProcessos = `
        SELECT t.balde, SUM(t.mediana) AS processos
        FROM (${sqlMediana(origemProcessos, ["fk_maquina", "balde"], "total")}) t
        GROUP BY t.balde
        ORDER BY t.balde ASC;
    `;

    var sqlAgora = `
        SELECT TIMESTAMPDIFF(SECOND, '1970-01-01', NOW()) AS agora;
    `;

    return Promise.all([
        database.executar(sqlUso, [balde, balde, idEmpresa, segundosJanela]),
        database.executar(sqlProcessos, [balde, balde, idEmpresa, segundosJanela]),
        database.executar(sqlAgora)
    ]).then(function (r) {
        return {
            balde: balde,
            pontos: periodo.pontos,
            agora: Number(r[2][0].agora),
            uso: r[0],
            processos: r[1]
        };
    });
}

// Infraestrutura: máquinas online, disponibilidade, alertas ativos e processos críticos
function buscarInfra(idEmpresa, chavePeriodo) {
    var periodo = obterPeriodo(chavePeriodo);

    var sqlMaquinas = `
        SELECT
            COUNT(DISTINCT m.id) AS total,
            COUNT(DISTINCT CASE
                WHEN NOT EXISTS (
                        SELECT 1
                        FROM configuracao cfg
                        JOIN status_maquina sm ON cfg.fk_statusMaquina = sm.id
                        WHERE cfg.fk_maquina = m.id
                          AND LOWER(sm.estado) IN ${STATUS_OFFLINE}
                     )
                 AND EXISTS (
                        SELECT 1
                        FROM leitura l
                        WHERE l.configuracao_fk_maquina = m.id
                          AND l.data_hora >= NOW() - INTERVAL 10 MINUTE
                     )
                THEN m.id
            END) AS online
        FROM maquina m
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA};
    `;

    // um alerta ativo = uma máquina/componente com leitura fora do limite nos últimos 30 minutos
    var sqlAlertas = `
        SELECT COUNT(DISTINCT CONCAT(l.configuracao_fk_maquina, '-', l.configuracao_fk_componente)) AS total
        FROM leitura_alerta la
        JOIN leitura l ON la.fk_leitura = l.id
        JOIN maquina m ON l.configuracao_fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND l.data_hora >= NOW() - INTERVAL 30 MINUTE;
    `;

    // processos críticos: último snapshot de cada máquina com consumo acima do limite crítico configurado
    var sqlCriticos = `
        SELECT COUNT(*) AS total
        FROM processo_captura p
        JOIN (
            SELECT fk_maquina, MAX(data_hora) AS ultima
            FROM processo_captura
            WHERE data_hora >= NOW() - INTERVAL 15 MINUTE
            GROUP BY fk_maquina
        ) u ON u.fk_maquina = p.fk_maquina AND u.ultima = p.data_hora
        JOIN maquina m ON p.fk_maquina = m.id
        ${JOIN_EMPRESA}
        WHERE ${FILTRO_EMPRESA}
          AND p.nome NOT IN ('Outros', 'System Idle Process', 'Idle')
          AND (p.cpu_pct >= ? OR p.ram_pct >= ?);
    `;

    return configuracaoModel.buscarAtuais(idEmpresa)
        .catch(function () { return []; })
        .then(function (limites) {
            var limiteCpu = 80;
            var limiteRam = 80;

            for (var i = 0; i < limites.length; i++) {
                var nome = String(limites[i].componente || "").toUpperCase();
                var critico = Number(limites[i].limite_critico);
                if (nome === "CPU" && critico > 0) limiteCpu = critico;
                if (nome === "RAM" && critico > 0) limiteRam = critico;
            }

            return Promise.all([
                database.executar(sqlMaquinas, [idEmpresa]),
                database.executar(sqlAlertas, [idEmpresa]),
                database.executar(sqlCriticos, [idEmpresa, limiteCpu, limiteRam])
            ]);
        })
        .then(function (r) {
            var total = Number(r[0][0].total) || 0;
            var online = Number(r[0][0].online) || 0;
            // disponibilidade = parcela das máquinas monitoradas que está online agora
            var disponibilidade = total > 0 ? (online / total) * 100 : 0;

            return {
                maquinas_total: total,
                maquinas_online: online,
                alertas_ativos: Number(r[1][0].total) || 0,
                processos_criticos: Number(r[2][0].total) || 0,
                disponibilidade: Math.round(disponibilidade * 10) / 10
            };
        });
}

// Últimos alertas do período: um por máquina/componente (o mais recente), com o total de ocorrências
function buscarAlertas(idEmpresa, chavePeriodo) {
    var periodo = obterPeriodo(chavePeriodo);

    var sql = `
        SELECT
            m.hostname AS maquina,
            tc.tipo AS componente,
            ROUND(l.valor, 1) AS valor,
            ROUND(da.valor_limite, 0) AS limite,
            CASE
                WHEN LOWER(dsc.status_alerta) LIKE '%crítico%' OR LOWER(dsc.status_alerta) LIKE '%critico%' THEN 'Crítico'
                ELSE 'Alerta'
            END AS nivel,
            u.ocorrencias AS ocorrencias,
            DATE_FORMAT(l.data_hora, '%H:%i') AS hora,
            DATE_FORMAT(l.data_hora, '%d/%m %H:%i') AS data_hora
        FROM leitura_alerta la
        JOIN leitura l ON la.fk_leitura = l.id
        JOIN definicao_alerta da ON la.fk_definicaoAlerta = da.id
        JOIN descricao_alerta dsc ON da.fk_alerta_descricao = dsc.id
        JOIN componente comp ON l.configuracao_fk_componente = comp.id
        JOIN tipo_componente tc ON comp.fk_tipoComponente = tc.id
        JOIN maquina m ON l.configuracao_fk_maquina = m.id
        ${JOIN_EMPRESA}
        JOIN (
            SELECT
                l2.configuracao_fk_maquina AS maquina_id,
                l2.configuracao_fk_componente AS componente_id,
                MAX(l2.data_hora) AS ultima,
                COUNT(*) AS ocorrencias
            FROM leitura_alerta la2
            JOIN leitura l2 ON la2.fk_leitura = l2.id
            WHERE l2.data_hora >= NOW() - INTERVAL ? SECOND
            GROUP BY l2.configuracao_fk_maquina, l2.configuracao_fk_componente
        ) u ON u.maquina_id = l.configuracao_fk_maquina
           AND u.componente_id = l.configuracao_fk_componente
           AND u.ultima = l.data_hora
        WHERE ${FILTRO_EMPRESA}
        ORDER BY l.data_hora DESC
        LIMIT 6;
    `;

    return database.executar(sql, [periodo.segundos, idEmpresa]);
}

module.exports = {
    PERIODOS,
    _sqlMediana: sqlMediana,
    _sqlMedianaProcessos: sqlMedianaProcessos,
    buscarKpis,
    buscarProcessos,
    buscarSerie,
    buscarInfra,
    buscarAlertas
};
