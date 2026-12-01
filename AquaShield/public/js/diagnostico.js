var mysql = require("mysql2");
var database = require("../../src/database/config");

var JANELAS_PERMITIDAS = {
    "15m": "15 MINUTE",
    "1h": "1 HOUR",
    "6h": "6 HOUR",
    "24h": "24 HOUR"
};

function normalizarInteiro(valor) {
    var num = Number.parseInt(valor, 10);
    return Number.isInteger(num) && num > 0 ? num : null;
}

function escaparTexto(valor) {
    if (valor === undefined || valor === null || valor === "") {
        return "NULL";
    }
    return mysql.escape(String(valor).trim());
}

function listarMaquinasEmpresa(idEmpresa) {
    var id = normalizarInteiro(idEmpresa);
    var instrucaoSql = `
        SELECT
            m.id,
            m.hostname,
            m.mac_address,
            m.sistema_operacional,
            m.versao_so,
            e.id AS fk_eta,
            e.uf AS eta_uf,
            c.nome AS nome_cco,
            COALESCE(
                (
                    SELECT sm.estado
                    FROM configuracao cfg
                    JOIN status_maquina sm ON cfg.fk_statusMaquina = sm.id
                    WHERE cfg.fk_maquina = m.id
                    LIMIT 1
                ),
                'Ativo'
            ) AS estado_maquina
        FROM maquina m
        JOIN eta e ON m.fk_eta = e.id
        JOIN cco c ON e.fk_cco = c.id
        WHERE c.fk_empresa = ${id}
          AND m.ativo = 1
          AND c.ativo = 1
        ORDER BY m.id ASC;
    `;

    return database.executar(instrucaoSql);
}

function buscarTelemetria(idMaquina, janela) {
    var id = normalizarInteiro(idMaquina);
    var intervalo = JANELAS_PERMITIDAS[janela] || JANELAS_PERMITIDAS["15m"];

    var instrucaoSql = `
        SELECT
            dt.id,
            dt.fk_maquina,
            DATE_FORMAT(dt.data_hora, '%Y-%m-%d %H:%i:%s') AS data_hora_iso,
            DATE_FORMAT(dt.data_hora, '%d/%m/%Y %H:%i:%s') AS data_hora_fmt,
            DATE_FORMAT(dt.data_hora, '%H:%i:%s') AS horario,
            dt.cpu_uso_pct,
            dt.cpu_iowait_pct,
            dt.ram_uso_pct,
            dt.swap_uso_pct,
            dt.disco_uso_pct,
            dt.disco_atividade_pct,
            dt.disco_latencia_leitura_ms,
            dt.disco_latencia_escrita_ms,
            dt.rede_download_mbps,
            dt.rede_upload_mbps,
            dt.rede_latencia_ms,
            dt.rede_erros_pacotes
        FROM diagnostico_telemetria dt
        WHERE dt.fk_maquina = ${id}
          AND dt.data_hora >= NOW() - INTERVAL ${intervalo}
        ORDER BY dt.data_hora ASC;
    `;

    return database.executar(instrucaoSql);
}

function buscarUltimaColetaMaquina(idMaquina) {
    var id = normalizarInteiro(idMaquina);

    var instrucaoSql = `
        SELECT
            DATE_FORMAT(MAX(data_hora), '%d/%m/%Y %H:%i:%s') AS ultima_coleta_fmt,
            TIMESTAMPDIFF(SECOND, MAX(data_hora), NOW()) AS segundos_desde_ultima
        FROM diagnostico_telemetria
        WHERE fk_maquina = ${id};
    `;

    return database.executar(instrucaoSql);
}

function buscarLimitesMaquina(idMaquina) {
    var id = normalizarInteiro(idMaquina);

    var instrucaoSql = `
        SELECT
            tc.id AS fk_tipo,
            tc.tipo AS componente,
            comp.valor_maximo,
            da.valor_limite AS limite_atencao,
            da_crit.valor_limite AS limite_critico
        FROM configuracao cfg
        JOIN componente comp ON cfg.fk_componente = comp.id
        JOIN tipo_componente tc ON comp.fk_tipoComponente = tc.id
        JOIN definicao_alerta da ON comp.fk_definicaoAlerta = da.id
        LEFT JOIN definicao_alerta da_crit ON comp.fk_definicaoAlertaCritico = da_crit.id
        WHERE cfg.fk_maquina = ${id}
        ORDER BY tc.id ASC;
    `;

    return database.executar(instrucaoSql);
}

function buscarAlertasRecentes(idMaquina, janela) {
    var id = normalizarInteiro(idMaquina);
    var intervalo = JANELAS_PERMITIDAS[janela] || JANELAS_PERMITIDAS["15m"];

    var instrucaoSql = `
        SELECT
            COUNT(*) AS total_alertas,
            SUM(
                CASE
                    WHEN LOWER(dsc.status_alerta) LIKE '%crítico%'
                      OR LOWER(dsc.status_alerta) LIKE '%critico%'
                    THEN 1 ELSE 0
                END
            ) AS total_criticos
        FROM leitura_alerta la
        JOIN leitura l ON la.fk_leitura = l.id
        JOIN definicao_alerta da ON la.fk_definicaoAlerta = da.id
        JOIN descricao_alerta dsc ON da.fk_alerta_descricao = dsc.id
        WHERE l.configuracao_fk_maquina = ${id}
          AND l.data_hora >= NOW() - INTERVAL ${intervalo};
    `;

    return database.executar(instrucaoSql);
}

function listarEpisodios(idMaquina) {
    var id = normalizarInteiro(idMaquina);

    var instrucaoSql = `
        SELECT
            eg.id,
            eg.fk_maquina,
            m.hostname AS maquina_hostname,
            DATE_FORMAT(eg.data_hora_inicio, '%d/%m %H:%i:%s') AS inicio_fmt,
            DATE_FORMAT(eg.data_hora_inicio, '%Y-%m-%dT%H:%i:%s') AS inicio_iso,
            DATE_FORMAT(eg.data_hora_fim, '%d/%m %H:%i:%s') AS fim_fmt,
            DATE_FORMAT(eg.data_hora_fim, '%Y-%m-%dT%H:%i:%s') AS fim_iso,
            eg.componente_principal,
            eg.componentes_correlacionados,
            eg.severidade,
            eg.status_investigacao,
            eg.diagnostico_analista,
            eg.fk_usuario_analista,
            u.nome AS analista_nome
        FROM episodio_gargalo eg
        JOIN maquina m ON eg.fk_maquina = m.id
        LEFT JOIN usuario u ON eg.fk_usuario_analista = u.id
        WHERE eg.fk_maquina = ${id}
        ORDER BY eg.data_hora_inicio DESC, eg.id DESC
        LIMIT 50;
    `;

    return database.executar(instrucaoSql);
}

function criarEpisodio(dados) {
    var fkMaquina = normalizarInteiro(dados.fkMaquina);
    var fkUsuario = normalizarInteiro(dados.fkUsuarioAnalista);
    var inicioSql = dados.dataHoraInicio
        ? escaparTexto(String(dados.dataHoraInicio).replace("T", " "))
        : "NOW()";
    var fimSql = dados.dataHoraFim
        ? escaparTexto(String(dados.dataHoraFim).replace("T", " "))
        : "NULL";

    var instrucaoSql = `
        INSERT INTO episodio_gargalo (
            fk_maquina,
            data_hora_inicio,
            data_hora_fim,
            componente_principal,
            componentes_correlacionados,
            severidade,
            status_investigacao,
            diagnostico_analista,
            fk_usuario_analista
        ) VALUES (
            ${fkMaquina},
            ${inicioSql},
            ${fimSql},
            ${escaparTexto(dados.componentePrincipal)},
            ${escaparTexto(dados.componentesCorrelacionados)},
            ${escaparTexto(dados.severidade)},
            ${escaparTexto(dados.statusInvestigacao || "Aberto")},
            ${escaparTexto(dados.diagnosticoAnalista)},
            ${fkUsuario ? fkUsuario : "NULL"}
        );
    `;

    return database.executar(instrucaoSql);
}

function atualizarEpisodio(idEpisodio, dados) {
    var id = normalizarInteiro(idEpisodio);
    var fkUsuario = normalizarInteiro(dados.fkUsuarioAnalista);

    var fimSql = "data_hora_fim";
    if (dados.encerrarAgora) {
        fimSql = "COALESCE(data_hora_fim, NOW())";
    } else if (dados.dataHoraFim === "") {
        fimSql = "NULL";
    } else if (dados.dataHoraFim) {
        fimSql = escaparTexto(String(dados.dataHoraFim).replace("T", " "));
    }

    var instrucaoSql = `
        UPDATE episodio_gargalo
        SET
            status_investigacao = ${escaparTexto(dados.statusInvestigacao)},
            severidade = ${escaparTexto(dados.severidade)},
            componente_principal = ${escaparTexto(dados.componentePrincipal)},
            componentes_correlacionados = ${escaparTexto(dados.componentesCorrelacionados)},
            diagnostico_analista = ${escaparTexto(dados.diagnosticoAnalista)},
            data_hora_fim = ${fimSql},
            fk_usuario_analista = ${fkUsuario ? fkUsuario : "fk_usuario_analista"}
        WHERE id = ${id};
    `;

    return database.executar(instrucaoSql);
}

function excluirEpisodio(idEpisodio) {
    var id = normalizarInteiro(idEpisodio);

    var instrucaoSql = `
        DELETE FROM episodio_gargalo
        WHERE id = ${id};
    `;

    return database.executar(instrucaoSql);
}

module.exports = {
    JANELAS_PERMITIDAS,
    normalizarInteiro,
    listarMaquinasEmpresa,
    buscarTelemetria,
    buscarUltimaColetaMaquina,
    buscarLimitesMaquina,
    buscarAlertasRecentes,
    listarEpisodios,
    criarEpisodio,
    atualizarEpisodio,
    excluirEpisodio
};