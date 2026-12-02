const database = require("../database/config");

// 1. Gráfico de Barras — Distribuição de Carga por Núcleo:
// Busca a última leitura registrada nos últimos 30 minutos para exibir
// a porcentagem de uso individual de cada núcleo lógico em tempo real.
function buscarDashboardCpu(idMaquina) {
    const instrucaoSql = `
        SELECT 
            utilizacao_por_nucleo
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = ${idMaquina}
          AND data_hora >= NOW() - INTERVAL 30 MINUTE
        ORDER BY data_hora DESC
        LIMIT 1;
    `;
    return database.executar(instrucaoSql);
}

// 2. KPI 1 — Frequência Mínima de Operação (MHz):
// Busca a menor frequência registrada nos últimos 30 min, o horário exato em que ocorreu
// e a frequência máxima da máquina (usada como referência para calcular o limite mínimo de 70%).
function buscarFrequenciaMinima(idMaquina) {
    const instrucaoSql = `
        SELECT 
            ROUND(frequencia_atual, 0) AS frequencia_minima_operacao,
            DATE_FORMAT(data_hora, '%H:%i:%s') AS horario_frequencia_minima,
            (
                SELECT ROUND(MAX(frequencia_maxima), 0) 
                FROM leitura_cpu_detalhada 
                WHERE fk_maquina = ${idMaquina} 
                  AND frequencia_maxima > 0
            ) AS frequencia_referencia
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = ${idMaquina}
          AND data_hora >= NOW() - INTERVAL 30 MINUTE
        ORDER BY frequencia_atual ASC, data_hora DESC
        LIMIT 1;
    `;
    return database.executar(instrucaoSql);
}

// 3. KPI 2 — Processos em Execução:
// Retorna a quantidade de processos ativos na última coleta junto com o total de núcleos da máquina
// para verificar se há fila acima da capacidade de processamento.
function buscarFilaExecucaoAtual(idMaquina) {
    const instrucaoSql = `
        SELECT 
            CAST(ROUND(load_average_1m, 0) AS UNSIGNED) AS fila_execucao_atual,
            nucleos_fisicos,
            nucleos_logicos
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = ${idMaquina}
          AND data_hora >= NOW() - INTERVAL 30 MINUTE
        ORDER BY data_hora DESC
        LIMIT 1;
    `;
    return database.executar(instrucaoSql);
}

// 4. KPI 3 — Espera por Disco e Rede (Percentil 95):
// Ordena as leituras de I/O Wait dos últimos 30 min e extrai o valor no percentil 95 (P95),
// ignorando picos isolados e mostrando o comportamento crítico real de espera de disco/rede.
function buscarEsperaIoP95(idMaquina) {
    const instrucaoSql = `
        WITH leituras_ordenadas AS (
            SELECT 
                tempo_iowait,
                PERCENT_RANK() OVER (ORDER BY tempo_iowait ASC) AS pct_rank
            FROM leitura_cpu_detalhada
            WHERE fk_maquina = ${idMaquina}
              AND data_hora >= NOW() - INTERVAL 30 MINUTE
        )
        SELECT 
            ROUND(
                COALESCE(
                    MIN(CASE WHEN pct_rank >= 0.95 THEN tempo_iowait END),
                    MAX(tempo_iowait)
                ), 
                2
            ) AS iowait_p95
        FROM leituras_ordenadas;
    `;
    return database.executar(instrucaoSql);
}

// 5. KPI 4 — Eventos de Saturação:
// Soma quantas vezes a CPU atingiu ou ultrapassou 80% de uso nos últimos 30 minutos.
function buscarEventosSaturacao(idMaquina) {
    const instrucaoSql = `
        SELECT 
            COALESCE(SUM(evento_saturacao), 0) AS total_eventos_saturacao
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = ${idMaquina}
          AND data_hora >= NOW() - INTERVAL 30 MINUTE;
    `;
    return database.executar(instrucaoSql);
}

// 6. Gráfico de Rosca — Estabilidade da CPU:
// Classifica todas as leituras dos últimos 30 min em três faixas de carga:
// Normal (< 50%), Atenção (50% a 79%) e Crítico (>= 80%).
function buscarEstabilidadeCpu(idMaquina) {
    const instrucaoSql = `
        SELECT 
            SUM(CASE WHEN utilizacao_total < 50 THEN 1 ELSE 0 END) AS leituras_normais,
            SUM(CASE WHEN utilizacao_total >= 50 AND utilizacao_total < 80 THEN 1 ELSE 0 END) AS leituras_atencao,
            SUM(CASE WHEN utilizacao_total >= 80 THEN 1 ELSE 0 END) AS leituras_criticas
        FROM leitura_cpu_detalhada
        WHERE fk_maquina = ${idMaquina}
          AND data_hora >= NOW() - INTERVAL 30 MINUTE;
    `;
    return database.executar(instrucaoSql);
}

// 7. Gráficos Temporais — Histórico Agrupado por Intervalo (5 min, 30 min ou 1 h):
// Agrupa as leituras em blocos fixos de tempo (dividindo o timestamp em segundos pelo intervalo)
// e retorna sempre os 10 blocos mais recentes em ordem cronológica.
function buscarHistoricoPorIntervalo(idMaquina, minutos) {
    const intervalo = [5, 30, 60].includes(Number(minutos)) ? Number(minutos) : 30;
    const segundosBloco = intervalo * 60;

    const instrucaoSql = `
        SELECT * FROM (
            SELECT 
                FLOOR(UNIX_TIMESTAMP(data_hora) / ${segundosBloco}) AS bloco_tempo,
                DATE_FORMAT(
                    FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(data_hora) / ${segundosBloco}) * ${segundosBloco}),
                    '%H:%i'
                ) AS horario,
                ROUND(AVG(tempo_user), 2) AS tempo_user,
                ROUND(AVG(tempo_system), 2) AS tempo_system,
                ROUND(AVG(tempo_iowait), 2) AS tempo_iowait,
                ROUND(AVG(capacidade_ociosa), 2) AS capacidade_ociosa,
                ROUND(AVG(frequencia_atual), 0) AS frequencia_atual,
                ROUND(MIN(frequencia_minima), 0) AS frequencia_minima,
                ROUND(MAX(frequencia_maxima), 0) AS frequencia_maxima
            FROM leitura_cpu_detalhada
            WHERE fk_maquina = ${idMaquina}
            GROUP BY bloco_tempo, horario
            ORDER BY bloco_tempo DESC
            LIMIT 10
        ) AS ultimos_blocos
        ORDER BY bloco_tempo ASC;
    `;

    return database.executar(instrucaoSql);
}

module.exports = {
    buscarDashboardCpu,
    buscarFrequenciaMinima,
    buscarFilaExecucaoAtual,
    buscarEsperaIoP95,
    buscarEventosSaturacao,
    buscarEstabilidadeCpu,
    buscarHistoricoPorIntervalo
};