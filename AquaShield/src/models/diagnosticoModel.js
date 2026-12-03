const database = require("../database/config");

function converterJanelaParaMinutos(janela) {
    switch (janela) {
        case "1h":
            return 60;
        case "6h":
            return 360;
        case "24h":
            return 1440;
        case "15m":
        default:
            return 15;
    }
}

function listarMaquinas(idEmpresa) {
    const sql = `
        SELECT m.id, m.hostname, m.mac_address, m.sistema_operacional, m.ativo
        FROM maquina m
        JOIN eta e ON m.fk_eta = e.id
        JOIN cco c ON e.fk_cco = c.id
        WHERE c.fk_empresa = ?
        ORDER BY m.hostname ASC
    `;
    return database.executar(sql, [idEmpresa]);
}

function buscarTelemetriaExata(idMaquina, janela) {
    const minutos = converterJanelaParaMinutos(janela);

    // Leituras pontuais exatas (sem média) apenas de CPU, RAM e Disco
    const sqlLeituras = `
        SELECT
            id,
            fk_maquina,
            data_hora,
            cpu_uso_pct,
            cpu_iowait_pct,
            ram_uso_pct,
            swap_uso_pct,
            disco_uso_pct,
            disco_atividade_pct,
            disco_latencia_leitura_ms,
            disco_latencia_escrita_ms
        FROM diagnostico_telemetria
        WHERE fk_maquina = ?
          AND data_hora >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
        ORDER BY data_hora ASC, id ASC
    `;

    // Picos reais (MAX) no período, sem usar média
    const sqlPicos = `
        SELECT
            COUNT(*) AS total_leituras,
            MAX(data_hora) AS ultima_leitura,
            MAX(cpu_uso_pct) AS pico_cpu_pct,
            MAX(cpu_iowait_pct) AS pico_cpu_iowait_pct,
            MAX(ram_uso_pct) AS pico_ram_pct,
            MAX(swap_uso_pct) AS pico_swap_pct,
            MAX(disco_uso_pct) AS pico_disco_uso_pct,
            MAX(disco_atividade_pct) AS pico_disco_atividade_pct,
            MAX(GREATEST(
                COALESCE(disco_latencia_leitura_ms, 0),
                COALESCE(disco_latencia_escrita_ms, 0)
            )) AS pico_disco_latencia_ms
        FROM diagnostico_telemetria
        WHERE fk_maquina = ?
          AND data_hora >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
    `;

    return Promise.all([
        database.executar(sqlLeituras, [idMaquina, minutos]),
        database.executar(sqlPicos, [idMaquina, minutos])
    ]).then(([leituras, picos]) => ({
        leituras,
        picos: picos[0] || null
    }));
}

function listarEpisodios(idMaquina) {
    const sql = `
        SELECT
            id,
            fk_maquina,
            data_hora_inicio,
            data_hora_fim,
            componente_principal,
            componentes_correlacionados,
            severidade,
            status_investigacao,
            diagnostico_analista,
            fk_usuario_analista
        FROM episodio_gargalo
        WHERE fk_maquina = ?
        ORDER BY data_hora_inicio DESC, id DESC
    `;
    return database.executar(sql, [idMaquina]);
}

function criarEpisodio(dados) {
    const sql = `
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
        )
        VALUES (?, NOW(), NULL, ?, ?, ?, ?, ?, ?)
    `;
    return database.executar(sql, [
        dados.fk_maquina,
        dados.componente_principal,
        dados.componentes_correlacionados || null,
        dados.severidade,
        dados.status_investigacao || "Aberto",
        dados.diagnostico_analista || null,
        dados.fk_usuario_analista || null
    ]);
}

function atualizarEpisodio(id, dados) {
    const sql = `
        UPDATE episodio_gargalo
        SET
            componente_principal = ?,
            componentes_correlacionados = ?,
            severidade = ?,
            status_investigacao = ?,
            diagnostico_analista = ?,
            fk_usuario_analista = COALESCE(?, fk_usuario_analista),
            data_hora_fim = CASE
                WHEN ? = 1 THEN COALESCE(data_hora_fim, NOW())
                ELSE data_hora_fim
            END
        WHERE id = ?
    `;
    return database.executar(sql, [
        dados.componente_principal,
        dados.componentes_correlacionados || null,
        dados.severidade,
        dados.status_investigacao,
        dados.diagnostico_analista || null,
        dados.fk_usuario_analista || null,
        dados.encerrar_agora ? 1 : 0,
        id
    ]);
}

function excluirEpisodio(id) {
    return database.executar("DELETE FROM episodio_gargalo WHERE id = ?", [id]);
}

module.exports = {
    listarMaquinas,
    buscarTelemetriaExata,
    listarEpisodios,
    criarEpisodio,
    atualizarEpisodio,
    excluirEpisodio
};