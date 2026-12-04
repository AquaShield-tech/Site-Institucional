// ==========================================
// DASHBOARD DE OCUPAÇÃO - AQUASHIELD
// ==========================================

document.addEventListener("DOMContentLoaded", async function () {

    // ==========================================
    // CONFIGURAÇÕES
    // ==========================================

    const INTERVALO = 5000;
    const LIMITE_DESATUALIZACAO = 90000;

    let graficoOcupacao = null;

    const rodapeGrafico = document.querySelector(
        ".chart-footnote"
    );


    // ==========================================
    // FORMATAÇÃO DOS VALORES
    // ==========================================

    function formatarNumero(valor, casas = 2) {

        if (
            valor === null ||
            valor === undefined ||
            !Number.isFinite(Number(valor))
        ) {

            return "--";
        }

        return Number(valor).toLocaleString("pt-BR", {

            minimumFractionDigits: casas,
            maximumFractionDigits: casas

        });
    }


    // ==========================================
    // STATUS DAS KPIs
    // ==========================================

    function atualizarStatus(id, status) {

        const elemento = document.getElementById(id);

        elemento.textContent = status;

        elemento.classList.remove(
            "normal",
            "warning",
            "alert",
            "critical",
            "neutral",
            "unavailable"
        );

        const situacao = String(status).toLowerCase();

        if (situacao === "normal") {

            elemento.classList.add("normal");

        } else if (situacao === "atenção") {

            elemento.classList.add("warning");

        } else if (situacao === "alerta") {

            elemento.classList.add(
                id === "forecastStatus"
                    ? "alert"
                    : "warning"
            );

        } else if (situacao === "crítico") {

            elemento.classList.add("critical");

        } else if (
            ["estimativa", "sem alta", "aguardando"]
                .includes(situacao)
        ) {

            elemento.classList.add("neutral");

        } else {

            elemento.classList.add("unavailable");
        }


        // ALTERAR SOMENTE A COR DO VALOR DA PREVISÃO

        if (id === "forecastStatus") {

            const valor = document.getElementById(
                "forecastValue"
            );

            valor.classList.remove(
                "normal",
                "warning",
                "alert",
                "critical",
                "neutral",
                "unavailable"
            );

            const classe = [
                "normal",
                "warning",
                "alert",
                "critical",
                "neutral",
                "unavailable"

            ].find(classe =>
                elemento.classList.contains(classe)
            );

            if (classe) {

                valor.classList.add(classe);
            }
        }
    }


    // ==========================================
    // CLASSIFICAR PREVISÃO DE ESGOTAMENTO
    // ==========================================

    function classificarPrevisao(dias) {

        if (dias <= 7) {

            return "Crítico";

        } else if (dias <= 15) {

            return "Alerta";

        } else if (dias <= 30) {

            return "Atenção";

        } else {

            return "Normal";
        }
    }


    // ==========================================
    // DADOS INDISPONÍVEIS
    // ==========================================

    function mostrarIndisponivel(mensagem) {

        document.getElementById("usedValue").textContent =
            "--";

        document.getElementById("freeValue").textContent =
            "--";

        document.getElementById("totalValue").textContent =
            "--";

        document.getElementById("forecastValue").textContent =
            "--";

        document.getElementById("usedDetail").textContent =
            "Dados indisponíveis";

        document.getElementById("freeDetail").textContent =
            "Dados indisponíveis";

        document.getElementById("forecastDetail").textContent =
            "Previsão indisponível";

        atualizarStatus("usedStatus", "--");

        atualizarStatus("freeStatus", "--");

        atualizarStatus("forecastStatus", "--");

        if (graficoOcupacao) {

            graficoOcupacao.data.labels = [];

            graficoOcupacao.data.datasets[0].data = [];

            graficoOcupacao.update("none");
        }

        if (rodapeGrafico) {

            rodapeGrafico.textContent = mensagem;
        }
    }


    // ==========================================
    // IDENTIFICAR EMPRESA E MÁQUINA
    // ==========================================

    if (!window.contextoDisco) {

        mostrarIndisponivel(
            "Aguardando integração do seletor de máquinas."
        );

        return;
    }

    const contexto = await window.contextoDisco;

    if (!contexto) {

        mostrarIndisponivel(
            "Selecione uma máquina para iniciar o monitoramento."
        );

        return;
    }

    const { idEmpresa, idMaquina } = contexto;


    // ==========================================
    // VERIFICAR HORÁRIO DA CAPTURA
    // ==========================================

    function capturaAtualizada(dataHora) {

        if (!dataHora) {

            return false;
        }

        const momentoCaptura =
            new Date(dataHora).getTime();

        if (!Number.isFinite(momentoCaptura)) {

            return false;
        }

        const diferenca =
            Date.now() - momentoCaptura;

        return diferenca >= -30000 &&
               diferenca <= LIMITE_DESATUALIZACAO;
    }


    // ==========================================
    // ATUALIZAR KPIs
    // ==========================================

    function atualizarKpis(dados) {

        document.getElementById("usedValue").textContent =
            `${formatarNumero(dados.espaco_utilizado)} GB`;

        document.getElementById("freeValue").textContent =
            `${formatarNumero(dados.espaco_livre)} GB`;

        document.getElementById("totalValue").textContent =
            `${formatarNumero(dados.capacidade_total)} GB`;

        document.getElementById("usedDetail").textContent =
            `${formatarNumero(dados.percentual_ocupacao)}% da capacidade utilizada`;

        document.getElementById("freeDetail").textContent =
            "Disponível para utilização";

        atualizarStatus(
            "usedStatus",
            dados.status_ocupacao
        );

        atualizarStatus(
            "freeStatus",
            dados.status_ocupacao
        );


        // ==========================================
        // PREVISÃO DE ESGOTAMENTO
        // ==========================================

        const valorPrevisao = document.getElementById(
            "forecastValue"
        );

        const detalhePrevisao = document.getElementById(
            "forecastDetail"
        );

        const dias = dados.previsao_esgotamento;

        const taxa = dados.crescimento_diario_gb;

        const taxaValida =
            taxa != null &&
            Number.isFinite(Number(taxa));


        // ==========================================
        // PREVISÃO CALCULADA
        // ==========================================

        if (

            dias != null &&

            typeof dias !== "boolean" &&

            String(dias).trim() !== "" &&

            Number.isFinite(Number(dias)) &&

            Number(dias) >= 0

        ) {

            valorPrevisao.textContent =
                `${formatarNumero(dias)} dias`;

            if (
                Number(dias) === 0 &&
                Number(dados.espaco_livre) === 0
            ) {

                detalhePrevisao.textContent =
                    "Sem espaço livre";

            } else if (
                taxaValida &&
                Number(taxa) > 0
            ) {

                detalhePrevisao.textContent =
                    `Crescimento estimado: ${formatarNumero(taxa)} GB/dia`;

            } else {

                detalhePrevisao.textContent =
                    "Estimativa baseada no histórico real";
            }

            atualizarStatus(
                "forecastStatus",
                classificarPrevisao(Number(dias))
            );


        // ==========================================
        // TENDÊNCIA NEGATIVA OU ESTÁVEL
        // ==========================================

        } else if (

            dados.motivo_previsao ===
                "sem_tendencia_alta" &&

            taxaValida

        ) {

            valorPrevisao.textContent =
                "Sem tendência de alta";

            if (Number(taxa) < 0) {

                detalhePrevisao.textContent =
                    `Redução estimada de ${formatarNumero(Math.abs(Number(taxa)))} GB/dia`;

            } else {

                detalhePrevisao.textContent =
                    "Armazenamento estável no histórico";
            }

            atualizarStatus(
                "forecastStatus",
                "Sem alta"
            );


        // ==========================================
        // HISTÓRICO INSUFICIENTE
        // ==========================================

        } else if (

            dados.motivo_previsao ===
                "historico_insuficiente"

        ) {

            valorPrevisao.textContent =
                "Calculando...";

            detalhePrevisao.textContent =
                "Aguardando histórico suficiente";

            atualizarStatus(
                "forecastStatus",
                "Aguardando"
            );


        // ==========================================
        // DADOS INVÁLIDOS
        // ==========================================

        } else {

            valorPrevisao.textContent =
                "Indisponível";

            detalhePrevisao.textContent =
                dados.motivo_previsao === "dados_invalidos"
                    ? "Não foi possível calcular a tendência"
                    : "Histórico insuficiente ou sem crescimento";

            atualizarStatus(
                "forecastStatus",
                "--"
            );
        }
    }


    // ==========================================
    // CALCULAR ESCALA DO GRÁFICO
    // ==========================================

    function calcularEscala(valores) {

        const validos = valores.filter(

            valor => Number.isFinite(valor)
        );

        if (validos.length === 0) {

            return {

                minimo: 0,

                maximo: 1
            };
        }

        const menor = Math.min(...validos);

        const maior = Math.max(...validos);

        const amplitude = maior - menor;

        const margem = Math.max(
            amplitude * 0.2,
            0.05
        );

        const minimo = Math.max(
            0,
            Math.floor((menor - margem) * 100) / 100
        );

        const maximo =
            Math.ceil((maior + margem) * 100) / 100;

        return {

            minimo,

            maximo
        };
    }


    // ==========================================
    // ATUALIZAR GRÁFICO DE CRESCIMENTO
    // ==========================================

    function atualizarGrafico(historico) {

        const registros = historico.filter(registro =>

            registro.espaco_utilizado !== null &&

            registro.espaco_utilizado !== undefined &&

            Number.isFinite(
                Number(registro.espaco_utilizado)
            ) &&

            Number.isFinite(
                new Date(registro.data_hora).getTime()
            )
        );

        const horarios = registros.map(registro =>

            new Date(registro.data_hora).toLocaleTimeString(
                "pt-BR",
                {

                    hour: "2-digit",

                    minute: "2-digit",

                    second: "2-digit"
                }
            )
        );

        const valores = registros.map(registro =>

            Number(registro.espaco_utilizado)
        );

        const escala = calcularEscala(valores);


        // ==========================================
        // CRIAR GRÁFICO
        // ==========================================

        if (graficoOcupacao === null) {

            const canvas = document.getElementById(
                "occupancyChart"
            );

            graficoOcupacao = new Chart(canvas, {

                type: "line",

                data: {

                    labels: horarios,

                    datasets: [{

                        label: "Espaço utilizado (GB)",

                        data: valores,

                        borderColor: "#47799c",

                        backgroundColor:
                            "rgba(71, 121, 156, 0.12)",

                        borderWidth: 2,

                        pointRadius: 2,

                        pointHoverRadius: 5,

                        tension: 0.3,

                        fill: true
                    }]
                },

                options: {

                    responsive: true,

                    maintainAspectRatio: false,

                    animation: false,

                    plugins: {

                        legend: {

                            display: false
                        },

                        tooltip: {

                            callbacks: {

                                label: function (contexto) {

                                    return "Espaço utilizado: " +

                                        formatarNumero(
                                            contexto.parsed.y,
                                            4
                                        ) + " GB";
                                }
                            }
                        }
                    },

                    scales: {

                        x: {

                            ticks: {

                                maxTicksLimit: 8
                            }
                        },

                        y: {

                            beginAtZero: false,

                            min: escala.minimo,

                            max: escala.maximo,

                            ticks: {

                                precision: 2,

                                maxTicksLimit: 6,

                                callback: function (valor) {

                                    return formatarNumero(valor)
                                        + " GB";
                                }
                            }
                        }
                    }
                }
            });

        } else {

            graficoOcupacao.data.labels = horarios;

            graficoOcupacao.data.datasets[0].data = valores;

            graficoOcupacao.options.scales.y.min =
                escala.minimo;

            graficoOcupacao.options.scales.y.max =
                escala.maximo;

            graficoOcupacao.update("none");
        }
    }


    // ==========================================
    // BUSCAR DADOS REAIS NA API
    // ==========================================

    async function buscarDados() {

        try {

            const respostaKpis = await fetch(

                `/disco/kpis/${idEmpresa}/${idMaquina}`,

                { cache: "no-store" }
            );

            if (

                respostaKpis.status === 404 ||

                respostaKpis.status === 204

            ) {

                mostrarIndisponivel(
                    "Nenhuma captura de armazenamento encontrada para esta máquina."
                );

                return;
            }

            if (!respostaKpis.ok) {

                throw new Error(
                    "Erro ao consultar KPIs."
                );
            }

            const dados = await respostaKpis.json();


            // ==========================================
            // VALIDAR CAPTURA
            // ==========================================

            if (!capturaAtualizada(dados.data_hora)) {

                mostrarIndisponivel(
                    "Captura desatualizada ou horário inválido. Verifique o monitoramento."
                );

                return;
            }


            // ==========================================
            // ATUALIZAR KPIs
            // ==========================================

            atualizarKpis(dados);


            // ==========================================
            // CONSULTAR HISTÓRICO
            // ==========================================

            const respostaHistorico = await fetch(

                `/disco/historico/${idEmpresa}/${idMaquina}/${dados.id_componente}`,

                { cache: "no-store" }
            );

            if (!respostaHistorico.ok) {

                throw new Error(
                    "Erro ao consultar histórico."
                );
            }

            const historico =
                await respostaHistorico.json();

            if (!Array.isArray(historico)) {

                throw new Error(
                    "Histórico recebido em formato inválido."
                );
            }

            atualizarGrafico(historico);


            // ==========================================
            // ATUALIZAR RODAPÉ DO GRÁFICO
            // ==========================================

            if (rodapeGrafico) {

                const ultimaCaptura = new Date(
                    dados.data_hora
                ).toLocaleString("pt-BR");

                rodapeGrafico.textContent =
                    `Dados reais da máquina monitorada. Última captura: ${ultimaCaptura}.`;
            }

        } catch (erro) {

            console.error(
                "Erro na dashboard de ocupação:",
                erro
            );

            mostrarIndisponivel(
                "Não foi possível consultar os dados de armazenamento."
            );

        } finally {

            setTimeout(
                buscarDados,
                INTERVALO
            );
        }
    }


    // ==========================================
    // INICIAR MONITORAMENTO
    // ==========================================

    buscarDados();

});