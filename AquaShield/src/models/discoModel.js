
var database = require("../database/config");


// ==========================================
// VALIDAR IDs RECEBIDOS
// ==========================================

function validarId(valor) {

    var id = Number(valor);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error("ID inválido.");
    }

    return id;
}


// ==========================================
// BUSCAR KPIs DE OCUPAÇÃO
// ==========================================

function buscarKpis(idEmpresa, idMaquina) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);

    var instrucaoSql = `
        SELECT
            ld.capacidade_total,
            ld.espaco_utilizado,
            ld.espaco_livre,
            ld.percentual_ocupacao,

            DATE_FORMAT(
                ld.data_hora,
                '%Y-%m-%dT%H:%i:%sZ'
            ) AS data_hora,

            ld.fk_componente AS id_componente,
            da.valor_limite AS limite_alerta,
            dc.valor_limite AS limite_critico

        FROM leitura_disco ld

        JOIN maquina m
            ON ld.fk_maquina = m.id

        JOIN eta e
            ON m.fk_eta = e.id

        JOIN cco c
            ON e.fk_cco = c.id

        JOIN componente comp
            ON ld.fk_componente = comp.id

        JOIN tipo_componente tc
            ON comp.fk_tipoComponente = tc.id

        JOIN definicao_alerta da
            ON comp.fk_definicaoAlerta = da.id

        LEFT JOIN definicao_alerta dc
            ON comp.fk_definicaoAlertaCritico = dc.id

        WHERE c.fk_empresa = ${idEmpresa}
          AND m.id = ${idMaquina}
          AND tc.tipo = 'Disco'
          AND m.ativo = 1
          AND c.ativo = 1

        ORDER BY ld.data_hora DESC, ld.id DESC

        LIMIT 1;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// HISTÓRICO DE OCUPAÇÃO
// ==========================================

function buscarHistorico(
    idEmpresa,
    idMaquina,
    idComponente
) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);
    idComponente = validarId(idComponente);

    var instrucaoSql = `
        SELECT
            ld.espaco_utilizado,

            DATE_FORMAT(
                ld.data_hora,
                '%Y-%m-%dT%H:%i:%sZ'
            ) AS data_hora

        FROM leitura_disco ld

        JOIN maquina m
            ON ld.fk_maquina = m.id

        JOIN eta e
            ON m.fk_eta = e.id

        JOIN cco c
            ON e.fk_cco = c.id

        WHERE c.fk_empresa = ${idEmpresa}
          AND m.id = ${idMaquina}
          AND ld.fk_componente = ${idComponente}
          AND m.ativo = 1
          AND c.ativo = 1

        ORDER BY ld.data_hora DESC, ld.id DESC

        LIMIT 60;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// HISTÓRICO PARA PREVISÃO DE ESGOTAMENTO
// ==========================================

function buscarHistoricoPrevisao(
    idEmpresa,
    idMaquina,
    idComponente
) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);
    idComponente = validarId(idComponente);

    var instrucaoSql = `
        SELECT
            AVG(ld.espaco_utilizado) AS espaco_utilizado,

            AVG(
                TIMESTAMPDIFF(
                    SECOND,
                    '1970-01-01 00:00:00',
                    ld.data_hora
                )
            ) AS timestamp_segundos,

            MIN(ld.data_hora) AS primeira_captura,
            MAX(ld.data_hora) AS ultima_captura

        FROM leitura_disco ld

        JOIN maquina m
            ON ld.fk_maquina = m.id

        JOIN eta e
            ON m.fk_eta = e.id

        JOIN cco c
            ON e.fk_cco = c.id

        WHERE c.fk_empresa = ${idEmpresa}
          AND m.id = ${idMaquina}
          AND ld.fk_componente = ${idComponente}
          AND m.ativo = 1
          AND c.ativo = 1

          AND ld.data_hora >=
              UTC_TIMESTAMP() - INTERVAL 7 DAY

        GROUP BY DATE_FORMAT(
            ld.data_hora,
            '%Y-%m-%d %H:%i'
        )

        ORDER BY timestamp_segundos ASC;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// QUANTIDADE DE AVISOS DE OCUPAÇÃO
// ==========================================

function buscarAvisos(
    idEmpresa,
    idMaquina,
    idComponente
) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);
    idComponente = validarId(idComponente);

    var instrucaoSql = `
        WITH capturas AS (

            SELECT
                ld.id,
                ld.data_hora,

                CASE
                    WHEN ld.percentual_ocupacao IS NULL
                      OR da.valor_limite IS NULL
                      OR dc.valor_limite IS NULL
                      OR da.valor_limite >= dc.valor_limite
                        THEN 1

                    ELSE 0

                END AS incompleta,

                CASE
                    WHEN ld.percentual_ocupacao >= dc.valor_limite
                        THEN 2

                    WHEN ld.percentual_ocupacao >= da.valor_limite
                        THEN 1

                    ELSE 0

                END AS nivel

            FROM leitura_disco ld

            JOIN maquina m
                ON ld.fk_maquina = m.id

            JOIN eta e
                ON m.fk_eta = e.id

            JOIN cco c
                ON e.fk_cco = c.id

            JOIN componente comp
                ON ld.fk_componente = comp.id

            JOIN definicao_alerta da
                ON comp.fk_definicaoAlerta = da.id

            LEFT JOIN definicao_alerta dc
                ON comp.fk_definicaoAlertaCritico = dc.id

            WHERE c.fk_empresa = ${idEmpresa}
              AND m.id = ${idMaquina}
              AND ld.fk_componente = ${idComponente}
              AND m.ativo = 1
              AND c.ativo = 1

              AND (

                  ld.data_hora >=
                      UTC_TIMESTAMP() - INTERVAL 24 HOUR

                  OR ld.id = (

                      SELECT anterior.id

                      FROM leitura_disco anterior

                      WHERE anterior.fk_maquina = ${idMaquina}

                        AND anterior.fk_componente =
                            ${idComponente}

                        AND anterior.data_hora <
                            UTC_TIMESTAMP() - INTERVAL 24 HOUR

                      ORDER BY
                          anterior.data_hora DESC,
                          anterior.id DESC

                      LIMIT 1
                  )
              )
        ),

        transicoes AS (

            SELECT
                data_hora,
                nivel,

                LAG(nivel, 1, 0) OVER (

                    ORDER BY data_hora, id

                ) AS nivel_anterior

            FROM capturas
        )

        SELECT

            COALESCE(SUM(

                CASE

                    WHEN nivel = 1
                     AND nivel_anterior = 0

                    THEN 1 ELSE 0

                END

            ), 0) AS alertas,

            COALESCE(SUM(

                CASE

                    WHEN nivel = 2
                     AND nivel_anterior < 2

                    THEN 1 ELSE 0

                END

            ), 0) AS criticos,

            (
                SELECT

                    CASE

                        WHEN COUNT(*) = 0
                            THEN 1

                        WHEN MAX(data_hora) <
                            UTC_TIMESTAMP() - INTERVAL 90 SECOND
                            THEN 1

                        WHEN MAX(data_hora) >
                            UTC_TIMESTAMP() + INTERVAL 30 SECOND
                            THEN 1

                        WHEN SUM(incompleta) > 0
                            THEN 1

                        ELSE 0

                    END

                FROM capturas

                WHERE data_hora >=
                    UTC_TIMESTAMP() - INTERVAL 24 HOUR

            ) AS parcial

        FROM transicoes

        WHERE data_hora >=
            UTC_TIMESTAMP() - INTERVAL 24 HOUR;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// BUSCAR KPIs DE SAÚDE DO DISCO
// ==========================================

function buscarKpisSaude(
    idEmpresa,
    idMaquina
) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);

    var instrucaoSql = `
        SELECT

            ls.estado_smart,

            ls.temperatura AS temperatura_atual,

            ls.horas_funcionamento,

            ls.fk_componente AS id_componente,

            cs.limite_alerta_temperatura,

            cs.limite_critico_temperatura,

            DATE_FORMAT(
                ls.data_hora,
                '%Y-%m-%dT%H:%i:%sZ'
            ) AS data_hora,

            (

                SELECT MAX(h.temperatura)

                FROM leitura_saude_disco h

                WHERE h.fk_maquina = ls.fk_maquina

                  AND h.fk_componente = ls.fk_componente

                  AND h.data_hora >=
                      UTC_TIMESTAMP() - INTERVAL 24 HOUR

            ) AS temperatura_maxima

        FROM leitura_saude_disco ls

        JOIN maquina m
            ON ls.fk_maquina = m.id

        JOIN eta e
            ON m.fk_eta = e.id

        JOIN cco c
            ON e.fk_cco = c.id

        JOIN componente comp
            ON ls.fk_componente = comp.id

        JOIN tipo_componente tc
            ON comp.fk_tipoComponente = tc.id

        LEFT JOIN configuracao_saude_disco cs

            ON cs.fk_maquina = ls.fk_maquina

            AND cs.fk_componente = ls.fk_componente

        WHERE c.fk_empresa = ${idEmpresa}

          AND m.id = ${idMaquina}

          AND tc.tipo = 'Disco'

          AND m.ativo = 1

          AND c.ativo = 1

        ORDER BY ls.data_hora DESC, ls.id DESC

        LIMIT 1;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// HISTÓRICO DE TEMPERATURA
// ==========================================

function buscarHistoricoSaude(
    idEmpresa,
    idMaquina,
    idComponente
) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);
    idComponente = validarId(idComponente);

    var instrucaoSql = `
        SELECT

            ls.temperatura,

            DATE_FORMAT(
                ls.data_hora,
                '%Y-%m-%dT%H:%i:%sZ'
            ) AS data_hora

        FROM leitura_saude_disco ls

        JOIN maquina m
            ON ls.fk_maquina = m.id

        JOIN eta e
            ON m.fk_eta = e.id

        JOIN cco c
            ON e.fk_cco = c.id

        WHERE c.fk_empresa = ${idEmpresa}

          AND m.id = ${idMaquina}

          AND ls.fk_componente = ${idComponente}

          AND m.ativo = 1

          AND c.ativo = 1

        ORDER BY ls.data_hora DESC, ls.id DESC

        LIMIT 120;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// QUANTIDADE DE AVISOS DE SAÚDE
// ==========================================

function buscarAvisosSaude(
    idEmpresa,
    idMaquina,
    idComponente
) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);
    idComponente = validarId(idComponente);

    var instrucaoSql = `
        WITH capturas AS (

            SELECT

                ls.id,

                ls.data_hora,

                CASE

                    WHEN ls.temperatura IS NULL
                      OR cs.limite_alerta_temperatura IS NULL
                      OR cs.limite_critico_temperatura IS NULL
                        THEN NULL

                    WHEN ls.temperatura >=
                        cs.limite_critico_temperatura
                        THEN 2

                    WHEN ls.temperatura >=
                        cs.limite_alerta_temperatura
                        THEN 1

                    ELSE 0

                END AS nivel_temperatura,

                CASE

                    WHEN ls.estado_smart = 0
                        THEN 2

                    WHEN ls.estado_smart = 1
                        THEN 0

                    ELSE NULL

                END AS nivel_smart

            FROM leitura_saude_disco ls

            JOIN maquina m
                ON ls.fk_maquina = m.id

            JOIN eta e
                ON m.fk_eta = e.id

            JOIN cco c
                ON e.fk_cco = c.id

            LEFT JOIN configuracao_saude_disco cs

                ON cs.fk_maquina = ls.fk_maquina

                AND cs.fk_componente = ls.fk_componente

            WHERE c.fk_empresa = ${idEmpresa}

              AND m.id = ${idMaquina}

              AND ls.fk_componente = ${idComponente}

              AND m.ativo = 1

              AND c.ativo = 1

              AND (

                  ls.data_hora >=
                      UTC_TIMESTAMP() - INTERVAL 24 HOUR

                  OR ls.id = (

                      SELECT anterior.id

                      FROM leitura_saude_disco anterior

                      WHERE anterior.fk_maquina = ${idMaquina}

                        AND anterior.fk_componente =
                            ${idComponente}

                        AND anterior.temperatura IS NOT NULL

                        AND anterior.data_hora <
                            UTC_TIMESTAMP() - INTERVAL 24 HOUR

                      ORDER BY
                          anterior.data_hora DESC,
                          anterior.id DESC

                      LIMIT 1
                  )

                  OR ls.id = (

                      SELECT anterior.id

                      FROM leitura_saude_disco anterior

                      WHERE anterior.fk_maquina = ${idMaquina}

                        AND anterior.fk_componente =
                            ${idComponente}

                        AND anterior.estado_smart IN (0, 1)

                        AND anterior.data_hora <
                            UTC_TIMESTAMP() - INTERVAL 24 HOUR

                      ORDER BY
                          anterior.data_hora DESC,
                          anterior.id DESC

                      LIMIT 1
                  )
              )
        ),

        niveis AS (

            SELECT
                id,
                data_hora,
                'Temperatura' AS metrica,
                nivel_temperatura AS nivel

            FROM capturas

            WHERE nivel_temperatura IS NOT NULL

            UNION ALL

            SELECT
                id,
                data_hora,
                'SMART' AS metrica,
                nivel_smart AS nivel

            FROM capturas

            WHERE nivel_smart IS NOT NULL
        ),

        transicoes AS (

            SELECT
                data_hora,
                metrica,
                nivel,

                LAG(nivel, 1, 0) OVER (

                    PARTITION BY metrica

                    ORDER BY data_hora, id

                ) AS nivel_anterior

            FROM niveis
        )

        SELECT

            COALESCE(SUM(

                CASE

                    WHEN nivel = 1
                     AND nivel_anterior = 0

                    THEN 1 ELSE 0

                END

            ), 0) AS alertas,

            COALESCE(SUM(

                CASE

                    WHEN nivel = 2
                     AND nivel_anterior < 2

                    THEN 1 ELSE 0

                END

            ), 0) AS criticos,

            (

                SELECT

                    CASE

                        WHEN COUNT(*) = 0
                            THEN 1

                        WHEN MAX(data_hora) <
                            UTC_TIMESTAMP() - INTERVAL 90 SECOND
                            THEN 1

                        WHEN SUM(

                            CASE

                                WHEN nivel_temperatura IS NULL
                                  OR nivel_smart IS NULL

                                THEN 1 ELSE 0

                            END

                        ) > 0

                            THEN 1

                        ELSE 0

                    END

                FROM capturas

                WHERE data_hora >=
                    UTC_TIMESTAMP() - INTERVAL 24 HOUR

            ) AS parcial

        FROM transicoes

        WHERE data_hora >=
            UTC_TIMESTAMP() - INTERVAL 24 HOUR;
    `;

    console.log("Executando SQL: \n" + instrucaoSql);

    return database.executar(instrucaoSql);
}


// ==========================================
// EXPORTAR FUNÇÕES
// ==========================================

module.exports = {

    // Ocupação

    buscarKpis,
    buscarHistorico,
    buscarHistoricoPrevisao,
    buscarAvisos,

    // Saúde

    buscarKpisSaude,
    buscarHistoricoSaude,
    buscarAvisosSaude

};
