var database = require("../database/config");

// Altere aqui quando mudar de teste ('RAM') para produção ('Disco')
const LIMITE_FALHA = 40;
const TIPO_MONITORADO = 'RAM';

function buscarMaquinasMonitoradas(idEmpresa) {
    const instrucaoSql = `
        SELECT DISTINCT m.id, m.hostname
        FROM maquina m
        JOIN eta e               ON e.id = m.fk_eta
        JOIN cco c                ON c.id = e.fk_cco
        JOIN configuracao cfg     ON cfg.fk_maquina = m.id
        JOIN componente comp      ON comp.id = cfg.fk_componente
        JOIN tipo_componente tc   ON tc.id = comp.fk_tipoComponente
        JOIN status_maquina s     ON s.id = cfg.fk_statusMaquina
        WHERE c.fk_empresa = ?
          AND c.ativo = 1
          AND m.ativo = 1
          AND tc.tipo = ?
          AND s.estado = 'Ativo'
        ORDER BY m.hostname ASC;
    `;

    return database.executar(instrucaoSql, [idEmpresa, TIPO_MONITORADO]);
}

function buscarKpis(idEmpresa, idMaquina) {
    const filtroMaquina = idMaquina ? "AND m.id = ?" : "";
    const filtroConfigMaquina = idMaquina ? "AND cfg.fk_maquina = ?" : "";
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
                WHERE c.fk_empresa = ?
                  AND m.ativo = 1
                  AND c.ativo = 1
                  AND tc.tipo = ?
                  AND l.valor > ?
                  AND l.data_hora >= NOW() - INTERVAL 24 HOUR
                  ${filtroMaquina}
            ) AS em_falha,
            (
                SELECT COUNT(DISTINCT cfg.fk_componente)
                FROM configuracao cfg
                JOIN componente comp     ON comp.id = cfg.fk_componente
                JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
                JOIN status_maquina s    ON s.id    = cfg.fk_statusMaquina
                JOIN maquina m           ON m.id    = cfg.fk_maquina
                JOIN eta e               ON e.id    = m.fk_eta
                JOIN cco c               ON c.id    = e.fk_cco
                WHERE c.fk_empresa = ?
                  AND c.ativo = 1
                  AND m.ativo = 1
                  AND tc.tipo = ?
                  AND s.estado = 'Ativo'
                  ${filtroConfigMaquina}
            ) AS total_ativos,
            (
                SELECT COUNT(DISTINCT m.id)
                FROM maquina m
                JOIN eta e               ON e.id = m.fk_eta
                JOIN cco c                ON c.id = e.fk_cco
                JOIN configuracao cfg     ON cfg.fk_maquina = m.id
                JOIN componente comp      ON comp.id = cfg.fk_componente
                JOIN tipo_componente tc   ON tc.id = comp.fk_tipoComponente
                JOIN status_maquina s     ON s.id = cfg.fk_statusMaquina
                WHERE c.fk_empresa = ?
                  AND c.ativo = 1
                  AND m.ativo = 1
                  AND tc.tipo = ?
                  AND s.estado = 'Ativo'
                  ${filtroMaquina}
            ) AS maquinas_monitoradas;
    `;

    const valores = [idEmpresa, TIPO_MONITORADO, LIMITE_FALHA];
    if (idMaquina) valores.push(idMaquina);
    valores.push(idEmpresa, TIPO_MONITORADO);
    if (idMaquina) valores.push(idMaquina);
    valores.push(idEmpresa, TIPO_MONITORADO);
    if (idMaquina) valores.push(idMaquina);

    console.log("Executando a instrução SQL (pedroDash - KPIs): \n" + instrucaoSql);
    return database.executar(instrucaoSql, valores);
}

function buscarFalhas24h(idEmpresa, idMaquina) {
    const filtroMaquina = idMaquina ? "AND m.id = ?" : "";
    var instrucaoSql = `
        SELECT DATE_FORMAT(l.data_hora, '%Hh') AS label, COUNT(*) AS falhas
        FROM leitura l
        JOIN componente comp     ON comp.id = l.configuracao_fk_componente
        JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
        JOIN maquina m           ON m.id    = l.configuracao_fk_maquina
        JOIN eta e               ON e.id    = m.fk_eta
        JOIN cco c               ON c.id    = e.fk_cco
        WHERE c.fk_empresa = ?
          AND c.ativo = 1
          AND m.ativo = 1
          AND tc.tipo = ?
          AND l.valor > ?
          AND l.data_hora >= NOW() - INTERVAL 24 HOUR
          ${filtroMaquina}
        GROUP BY DATE_FORMAT(l.data_hora, '%Y-%m-%d %H'), DATE_FORMAT(l.data_hora, '%Hh')
        ORDER BY DATE_FORMAT(l.data_hora, '%Y-%m-%d %H') ASC;
    `;

    console.log("Executando a instrução SQL (pedroDash - 24h): \n" + instrucaoSql);
    const valores = [idEmpresa, TIPO_MONITORADO, LIMITE_FALHA];
    if (idMaquina) valores.push(idMaquina);
    return database.executar(instrucaoSql, valores);
}

function buscarFalhasDias(idEmpresa, dias, idMaquina) {
    var intervalo = dias - 1;
    const filtroMaquina = idMaquina ? "AND m.id = ?" : "";
    var instrucaoSql = `
        SELECT DATE_FORMAT(l.data_hora, '%d/%m') AS label, COUNT(*) AS falhas
        FROM leitura l
        JOIN componente comp     ON comp.id = l.configuracao_fk_componente
        JOIN tipo_componente tc  ON tc.id   = comp.fk_tipoComponente
        JOIN maquina m           ON m.id    = l.configuracao_fk_maquina
        JOIN eta e               ON e.id    = m.fk_eta
        JOIN cco c               ON c.id    = e.fk_cco
        WHERE c.fk_empresa = ?
          AND c.ativo = 1
          AND m.ativo = 1
          AND tc.tipo = ?
          AND l.valor > ?
          AND l.data_hora >= CURDATE() - INTERVAL ${intervalo} DAY
          ${filtroMaquina}
        GROUP BY DATE(l.data_hora), DATE_FORMAT(l.data_hora, '%d/%m')
        ORDER BY DATE(l.data_hora) ASC;
    `;

    console.log(`Executando a instrução SQL (pedroDash - ${dias}d): \n` + instrucaoSql);
    const valores = [idEmpresa, TIPO_MONITORADO, LIMITE_FALHA];
    if (idMaquina) valores.push(idMaquina);
    return database.executar(instrucaoSql, valores);
}

function buscarHistoricoDetalhado(idEmpresa, dias, idMaquina) {
    var intervalo = dias - 1;
    const filtroMaquina = idMaquina ? "AND m.id = ?" : "";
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
        WHERE c.fk_empresa = ?
          AND c.ativo = 1
          AND m.ativo = 1
          AND tc.tipo = ?
          AND l.valor > ?
          AND l.data_hora >= CURDATE() - INTERVAL ${intervalo} DAY
          ${filtroMaquina}
        ORDER BY l.data_hora DESC
        LIMIT 30;
    `;

    console.log("Executando a instrução SQL (pedroDash - Histórico PDF): \n" + instrucaoSql);
    const valores = [idEmpresa, TIPO_MONITORADO, LIMITE_FALHA];
    if (idMaquina) valores.push(idMaquina);
    return database.executar(instrucaoSql, valores);
}

module.exports = {
    buscarMaquinasMonitoradas,
    buscarKpis,
    buscarFalhas24h,
    buscarFalhasDias,
    buscarHistoricoDetalhado,
    LIMITE_FALHA,
    TIPO_MONITORADO
};