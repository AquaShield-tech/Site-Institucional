
document.addEventListener("DOMContentLoaded", async () => {

    // ==========================================
    // 1. CONFIGURAÇÕES
    // ==========================================

    const INTERVALO = 5000;
    const LIMITE_DESATUALIZACAO = 90000;

    let graficoTemperatura = null;

    const rodapeGrafico = document.querySelector(
        ".chart-footnote"
    );


    // ==========================================
    // 2. FUNÇÕES AUXILIARES
    // ==========================================

    function atualizarTexto(id, valor) {

        const elemento = document.getElementById(id);

        if (elemento) {
            elemento.textContent = valor;
        }
    }


    function atualizarStatus(id, status) {

        const elemento = document.getElementById(id);

        if (!elemento) return;

        elemento.textContent = status;

        elemento.classList.remove(
            "warning",
            "critical",
            "neutral",
            "unavailable"
        );

        if (status === "Crítico") {

            elemento.classList.add("critical");

        } else if (
            status === "Alerta" ||
            status === "Atenção"
        ) {

            elemento.classList.add("warning");

        } else if (
            status === "Indeterminado" ||
            status === "Sem limite definido" ||
            status === "Indisponível" ||
            status === "--"
        ) {

            elemento.classList.add("unavailable");

        } else {

            elemento.classList.add("neutral");
        }
    }


    function numeroValido(valor) {

        return valor !== null &&
               valor !== undefined &&
               Number.isFinite(Number(valor));
    }


    // ==========================================
    // 3. ATUALIZAÇÃO DAS KPIs
    // ==========================================

    function atualizarKpis(dados) {

        // ESTADO GERAL SMART

        const estadoSmart =
            dados.estado_smart || "Indeterminado";

        atualizarTexto(
            "smartValue",
            estadoSmart
        );

        atualizarTexto(
            "smartDetail",
            "Resultado da avaliação SMART"
        );

        atualizarStatus(
            "smartStatus",
            estadoSmart
        );


        // TEMPERATURA MÁXIMA

        atualizarTexto(
            "temperatureValue",

            numeroValido(dados.temperatura_maxima)

                ? `${dados.temperatura_maxima} °C`

                : "--"
        );

        atualizarStatus(
            "temperatureStatus",

            numeroValido(dados.temperatura_maxima)

                ? dados.estado_temperatura_maxima ||
                    "Indeterminado"

                : "Indeterminado"
        );

        const detalheTemperatura = document
            .getElementById("temperatureValue")
            ?.closest(".kpi-card")
            ?.querySelector(".kpi-detail");

        if (detalheTemperatura) {

            detalheTemperatura.textContent =

                numeroValido(dados.temperatura_atual)

                    ? `Temperatura atual: ${dados.temperatura_atual} °C`

                    : "Temperatura atual indisponível";
        }


        // HORAS DE FUNCIONAMENTO

        atualizarTexto(
            "hoursValue",

            numeroValido(dados.horas_funcionamento)

                ? `${Number(
                    dados.horas_funcionamento
                ).toLocaleString("pt-BR")} h`

                : "--"
        );
    }


    // ==========================================
    // 4. GRÁFICO DE TEMPERATURA
    // ==========================================

    function atualizarGraficoTemperatura(historico) {

        const registros = historico.filter(item =>

            Number.isFinite(
                new Date(item.data_hora).getTime()
            )
        );

        const labels = registros.map(item =>

            new Date(
                item.data_hora
            ).toLocaleTimeString("pt-BR", {

                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            })
        );

        const temperaturas = registros.map(item =>

            numeroValido(item.temperatura)

                ? Number(item.temperatura)

                : null
        );


        // CRIAR GRÁFICO

        if (!graficoTemperatura) {

            const canvas = document.getElementById(
                "healthChart"
            );

            if (!canvas) {

                console.error(
                    "Canvas de temperatura não encontrado."
                );

                return;
            }

            graficoTemperatura = new Chart(canvas, {

                type: "line",

                data: {

                    labels: labels,

                    datasets: [{

                        label: "Temperatura do disco",

                        data: temperaturas,

                        borderColor: "#1687a8",

                        backgroundColor:
                            "rgba(22, 135, 168, 0.10)",

                        borderWidth: 3,

                        fill: true,

                        tension: 0.35,

                        pointRadius: 3,

                        pointHoverRadius: 5,

                        pointBackgroundColor: "#1687a8",

                        pointBorderColor: "#ffffff",

                        pointBorderWidth: 2,

                        spanGaps: false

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

                                    return `Temperatura: ${contexto.parsed.y} °C`;
                                }
                            }
                        }
                    },

                    scales: {

                        y: {

                            min: 0,

                            suggestedMax: 100,

                            title: {

                                display: true,

                                text: "Temperatura (°C)"
                            },

                            ticks: {

                                stepSize: 10,

                                callback: valor =>
                                    `${valor} °C`
                            },

                            grid: {

                                color: "#edf1f4"
                            }
                        },

                        x: {

                            grid: {

                                display: false
                            },

                            ticks: {

                                maxTicksLimit: 8
                            }
                        }
                    }
                }
            });


        // ATUALIZAR GRÁFICO EXISTENTE

        } else {

            graficoTemperatura.data.labels = labels;

            graficoTemperatura.data.datasets[0].data =
                temperaturas;

            graficoTemperatura.update("none");
        }
    }


    // ==========================================
    // 5. TRATAMENTO DE DADOS INDISPONÍVEIS
    // ==========================================

    function mostrarIndisponivel(mensagem) {

        atualizarKpis({

            estado_smart: "Indeterminado",

            temperatura_maxima: null,

            temperatura_atual: null,

            estado_temperatura_maxima: "Indeterminado",

            horas_funcionamento: null
        });

        atualizarTexto(
            "smartDetail",
            "Captura indisponível ou desatualizada"
        );

        if (graficoTemperatura) {

            atualizarGraficoTemperatura([]);
        }

        if (rodapeGrafico) {

            rodapeGrafico.textContent = mensagem;
        }
    }


    // ==========================================
    // 6. IDENTIFICAR EMPRESA E MÁQUINA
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
    // 7. VERIFICAR HORÁRIO DA CAPTURA
    // ==========================================

    function capturaAtualizada(dataHora) {

        if (!dataHora) {

            return false;
        }

        const ultimaCaptura = Date.parse(dataHora);

        if (!Number.isFinite(ultimaCaptura)) {

            return false;
        }

        const diferenca = Date.now() - ultimaCaptura;

        return diferenca >= -30000 &&
               diferenca <= LIMITE_DESATUALIZACAO;
    }


    // ==========================================
    // 8. BUSCAR KPIs NO MYSQL PELA API
    // ==========================================

    async function buscarDados() {

        try {

            const respostaKpis = await fetch(

                `/disco/saude/kpis/${idEmpresa}/${idMaquina}`,

                {
                    cache: "no-store"
                }
            );


            // MÁQUINA SEM CAPTURAS

            if (
                respostaKpis.status === 404 ||
                respostaKpis.status === 204
            ) {

                mostrarIndisponivel(
                    "Nenhuma captura de saúde encontrada para esta máquina."
                );

                return;
            }


            // ERRO NA API

            if (!respostaKpis.ok) {

                throw new Error(
                    "Erro ao consultar KPIs de saúde."
                );
            }

            const dados = await respostaKpis.json();


            // VERIFICAR CAPTURA

            if (!capturaAtualizada(dados.data_hora)) {

                mostrarIndisponivel(
                    "Captura de saúde desatualizada ou horário inválido. Verifique o monitoramento."
                );

                return;
            }


            // ATUALIZAR KPIs

            atualizarKpis(dados);


            // ==========================================
            // 9. BUSCAR HISTÓRICO DE TEMPERATURA
            // ==========================================

            const idComponente = dados.id_componente;

            try {

                const respostaHistorico = await fetch(

                    `/disco/saude/historico/${idEmpresa}/${idMaquina}/${idComponente}`,

                    {
                        cache: "no-store"
                    }
                );

                if (!respostaHistorico.ok) {

                    throw new Error(
                        "Erro ao consultar histórico de temperatura."
                    );
                }

                const historico =
                    await respostaHistorico.json();

                if (!Array.isArray(historico)) {

                    throw new Error(
                        "Histórico de temperatura inválido."
                    );
                }

                atualizarGraficoTemperatura(historico);


                // ATUALIZAR RODAPÉ

                if (rodapeGrafico) {

                    const ultimaCaptura = new Date(
                        dados.data_hora
                    ).toLocaleString("pt-BR");

                    rodapeGrafico.textContent =
                        `Dados reais da máquina monitorada. Última captura: ${ultimaCaptura}. SMART indisponível deve ser apresentado como indeterminado, não como saudável.`;
                }

            } catch (erro) {

                console.error(
                    "Erro no gráfico de temperatura:",
                    erro
                );

                if (graficoTemperatura) {

                    atualizarGraficoTemperatura([]);
                }

                if (rodapeGrafico) {

                    rodapeGrafico.textContent =
                        "Não foi possível consultar o histórico de temperatura.";
                }
            }

        } catch (erro) {

            console.error(
                "Erro ao buscar dados de saúde:",
                erro
            );

            mostrarIndisponivel(
                "Não foi possível consultar os dados de saúde da máquina."
            );

        } finally {

            setTimeout(
                buscarDados,
                INTERVALO
            );
        }
    }


    // ==========================================
    // 10. INICIALIZAÇÃO
    // ==========================================

    buscarDados();

});
