var database = require("../database/config");

// Altere aqui quando mudar de teste ('RAM') para produção ('Disco')
const LIMITE_FALHA = 40;
const TIPO_MONITORADO = 'RAM';

function buscarKpis(idEmpresa) {
    var instrucaoSql = `
        SELECT
            (
                SELECT COUNT(DISTINCT l.configuracao_fk_maquina)
                FROM leitura l
                JOIN componente comp     ON comp.id = l.configuracao_fk_componente
                JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
                JOIN maquina m           ON m.id    = l.configuracao_fk_maquina
                JOIN eta e               ON e.id    = m.fk_eta
                JOIN cco c               ON c.id    = e.fk_cco
                WHERE c.fk_empresa = ${idEmpresa}
                  AND m.ativo = 1
                  AND tc.tipo = '${TIPO_MONITORADO}'
                  AND l.valor > ${LIMITE_FALHA}
                  AND l.data_hora >= NOW() - INTERVAL 24 HOUR
            ) AS em_falha,
            (
                SELECT COUNT(DISTINCT cfg.fk_maquina)
                FROM configuracao cfg
                JOIN componente comp     ON comp.id = cfg.fk_componente
                JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
                JOIN status_maquina s    ON s.id    = cfg.fk_statusMaquina
                JOIN maquina m           ON m.id    = cfg.fk_maquina
                JOIN eta e               ON e.id    = m.fk_eta
                JOIN cco c               ON c.id    = e.fk_cco
                WHERE c.fk_empresa = ${idEmpresa}
                  AND m.ativo = 1
                  AND tc.tipo = '${TIPO_MONITORADO}'
                  AND s.estado = 'Ativo'
            ) AS total_ativos;
    `;

    console.log("Executando a instrução SQL (pedroDash - KPIs): \n" + instrucaoSql);
    return database.executar(instrucaoSql);
}

function buscarFalhas24h(idEmpresa) {
    var instrucaoSql = `
        SELECT DATE_FORMAT(l.data_hora, '%Hh') AS label, COUNT(*) AS falhas
        FROM leitura l
        JOIN componente comp     ON comp.id = l.configuracao_fk_componente
        JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
        JOIN maquina m           ON m.id    = l.configuracao_fk_maquina
        JOIN eta e               ON e.id    = m.fk_eta
        JOIN cco c               ON c.id    = e.fk_cco
        WHERE c.fk_empresa = ${idEmpresa}
          AND m.ativo = 1
          AND tc.tipo = '${TIPO_MONITORADO}'
          AND l.valor > ${LIMITE_FALHA}
          AND l.data_hora >= NOW() - INTERVAL 24 HOUR
        GROUP BY DATE_FORMAT(l.data_hora, '%Y-%m-%d %H'), DATE_FORMAT(l.data_hora, '%Hh')
        ORDER BY DATE_FORMAT(l.data_hora, '%Y-%m-%d %H') ASC;
    `;

    console.log("Executando a instrução SQL (pedroDash - 24h): \n" + instrucaoSql);
    return database.executar(instrucaoSql);
}

function buscarFalhasDias(idEmpresa, dias) {
    var intervalo = dias - 1;
    var instrucaoSql = `
        SELECT DATE_FORMAT(l.data_hora, '%d/%m') AS label, COUNT(*) AS falhas
        FROM leitura l
        JOIN componente comp     ON comp.id = l.configuracao_fk_componente
        JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
        JOIN maquina m           ON m.id    = l.configuracao_fk_maquina
        JOIN eta e               ON e.id    = m.fk_eta
        JOIN cco c               ON c.id    = e.fk_cco
        WHERE c.fk_empresa = ${idEmpresa}
          AND m.ativo = 1
          AND tc.tipo = '${TIPO_MONITORADO}'
          AND l.valor > ${LIMITE_FALHA}
          AND l.data_hora >= CURDATE() - INTERVAL ${intervalo} DAY
        GROUP BY DATE(l.data_hora), DATE_FORMAT(l.data_hora, '%d/%m')
        ORDER BY DATE(l.data_hora) ASC;
    `;

    console.log(`Executando a instrução SQL (pedroDash - ${dias}d): \n` + instrucaoSql);
    return database.executar(instrucaoSql);
}

module.exports = {
    buscarKpis,
    buscarFalhas24h,
    buscarFalhasDias
};

function buscarHistoricoDetalhado(idEmpresa, dias) {
    var intervalo = dias - 1;
    var instrucaoSql = `
        SELECT 
            DATE_FORMAT(l.data_hora, '%d/%m/%Y %H:%i:%s') AS data_hora,
            m.id AS id_maquina,
            m.hostname AS maquina,
            c.nome AS cco,
            l.valor AS valor_capturado
        FROM leitura l
        JOIN componente comp     ON comp.id = l.configuracao_fk_componente
        JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
        JOIN maquina m           ON m.id    = l.configuracao_fk_maquina
        JOIN eta e               ON e.id    = m.fk_eta
        JOIN cco c               ON c.id    = e.fk_cco
        WHERE c.fk_empresa = ${idEmpresa}
          AND m.ativo = 1
          AND tc.tipo = '${TIPO_MONITORADO}'
          AND l.valor > ${LIMITE_FALHA}
          AND l.data_hora >= CURDATE() - INTERVAL ${intervalo} DAY
        ORDER BY l.data_hora DESC
        LIMIT 30;
    `;

    console.log("Executando a instrução SQL (pedroDash - Histórico PDF): \n" + instrucaoSql);
    return database.executar(instrucaoSql);
}

module.exports = {
    buscarKpis,
    buscarFalhas24h,
    buscarFalhasDias,
    buscarHistoricoDetalhado,
    LIMITE_FALHA,
    TIPO_MONITORADO
};