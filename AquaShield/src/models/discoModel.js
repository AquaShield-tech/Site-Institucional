var database = require("../database/config");

// VALIDAR IDs

function validarId(valor) {

    var id = Number(valor);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error("ID inválido.");
    }

    return id;
}

// BUSCAR KPIs

function buscarKpis(idEmpresa, idMaquina) {

    idEmpresa = validarId(idEmpresa);
    idMaquina = validarId(idMaquina);

    var instrucaoSql = `
        SELECT
            m.hostname AS hostname,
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

// BUSCAR HISTÓRICO

function buscarHistorico(idEmpresa, idMaquina, idComponente) {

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

// HISTÓRICO PARA REGRESSÃO LINEAR

function buscarHistoricoPrevisao(idEmpresa, idMaquina, idComponente) {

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

// QUANTIDADE DE AVISOS

function buscarAvisos(idEmpresa, idMaquina, idComponente) {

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
                        AND anterior.fk_componente = ${idComponente}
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
                    WHEN nivel = 1 AND nivel_anterior = 0
                    THEN 1 ELSE 0
                END
            ), 0) AS alertas,

            COALESCE(SUM(
                CASE
                    WHEN nivel = 2 AND nivel_anterior < 2
                    THEN 1 ELSE 0
                END
            ), 0) AS criticos,

            (
                SELECT

                    CASE
                        WHEN COUNT(*) = 0 THEN 1

                        WHEN MAX(data_hora) <
                            UTC_TIMESTAMP() - INTERVAL 90 SECOND
                        THEN 1

                        WHEN MAX(data_hora) >
                            UTC_TIMESTAMP() + INTERVAL 30 SECOND
                        THEN 1

                        WHEN SUM(incompleta) > 0 THEN 1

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

module.exports = {

    buscarKpis,
    buscarHistorico,
    buscarHistoricoPrevisao,
    buscarAvisos

};