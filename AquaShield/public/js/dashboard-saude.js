document.addEventListener("DOMContentLoaded", () => {

    let graficoTemperatura;
    let graficoAvisos;

    // ==========================================
    // 1. FUNÇÕES AUXILIARES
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

        } else if (status === "Alerta") {

            elemento.classList.add("warning");

        } else if (
            status === "Indeterminado" ||
            status === "Sem limite definido"
        ) {

            elemento.classList.add("unavailable");
        }
    }


    // ==========================================
    // 2. ATUALIZAÇÃO DAS KPIs
    // ==========================================

    function atualizarKpis(dados) {

        atualizarTexto(
            "smartValue",
            dados.estado_smart
        );

        atualizarTexto(
            "smartDetail",
            "Resultado da avaliação SMART"
        );

        atualizarStatus(
            "smartStatus",
            dados.estado_smart
        );


        // Temperatura máxima

        atualizarTexto(
            "temperatureValue",
            dados.temperatura_maxima == null
                ? "--"
                : `${dados.temperatura_maxima} °C`
        );

        atualizarStatus(
            "temperatureStatus",
            dados.estado_temperatura
        );

        const detalheTemperatura = document
            .getElementById("temperatureValue")
            .closest(".kpi-card")
            .querySelector(".kpi-detail");

        detalheTemperatura.textContent =
            dados.temperatura_atual == null
                ? "Temperatura atual indisponível"
                : `Temperatura atual: ${dados.temperatura_atual} °C`;


        // Horas de funcionamento

        atualizarTexto(
            "hoursValue",
            dados.horas_funcionamento == null
                ? "--"
                : `${Number(
                    dados.horas_funcionamento
                ).toLocaleString("pt-BR")} h`
        );
    }


    // ==========================================
    // 3. GRÁFICO DE TEMPERATURA
    // ==========================================

    function atualizarGraficoTemperatura(historico) {

        const labels = historico.map(item =>
            new Date(item.horario).toLocaleTimeString("pt-BR")
        );

        const temperaturas = historico.map(
            item => item.temperatura
        );

        if (!graficoTemperatura) {

            graficoTemperatura = new Chart(
                document.getElementById("healthChart"),
                {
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

                            pointBorderWidth: 2

                        }]
                    },

                    options: {

                        responsive: true,

                        maintainAspectRatio: false,

                        plugins: {

                            legend: {
                                display: false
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
                                    callback: valor => `${valor} °C`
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
                }
            );

        } else {

            graficoTemperatura.data.labels = labels;

            graficoTemperatura.data.datasets[0].data =
                temperaturas;

            graficoTemperatura.update("none");
        }
    }


    // ==========================================
    // 4. TEXTO CENTRAL DOS AVISOS
    // ==========================================

    const textoCentro = {

        id: "textoCentro",

        afterDraw(chart) {

            const dados = chart.data.datasets[0].data;

            const total = dados.reduce(
                (soma, valor) => soma + valor,
                0
            );

            const ctx = chart.ctx;
            const area = chart.chartArea;

            const x = (area.left + area.right) / 2;
            const y = (area.top + area.bottom) / 2;

            ctx.save();

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillStyle = "#112d40";
            ctx.font = "600 28px Inter";

            ctx.fillText(
                chart.dadosDisponiveis ? total : "--",
                x,
                y - 8
            );

            ctx.fillStyle = "#6f8392";
            ctx.font = "400 12px Inter";

            ctx.fillText(
                chart.dadosDisponiveis
                    ? (chart.avaliacaoParcial
                        ? "parcial"
                        : "avisos")
                    : "Sem dados",
                x,
                y + 16
            );

            ctx.restore();
        }
    };


    // ==========================================
    // 5. GRÁFICO DE AVISOS
    // ==========================================

    function atualizarGraficoAvisos(avisos, disponiveis) {

        const valores = [
            avisos.criticos,
            avisos.alertas
        ];

        if (!graficoAvisos) {

            graficoAvisos = new Chart(
                document.getElementById("healthWarningsChart"),
                {

                    type: "doughnut",

                    data: {

                        labels: ["Crítico", "Alerta"],

                        datasets: [{

                            data: valores,

                            backgroundColor: [
                                "#dc2626",
                                "#f59e0b"
                            ],

                            borderColor: "#ffffff",

                            borderWidth: 2
                        }]
                    },

                    options: {

                        responsive: true,

                        maintainAspectRatio: false,

                        cutout: "68%",

                        plugins: {

                            legend: {

                                position: "bottom",

                                labels: {

                                    usePointStyle: true,

                                    boxWidth: 8,

                                    font: {
                                        family: "Inter",
                                        size: 12
                                    }
                                }
                            }
                        }
                    },

                    plugins: [textoCentro]
                }
            );

        }

        graficoAvisos.dadosDisponiveis = disponiveis;
        graficoAvisos.avaliacaoParcial = avisos.parcial;

        graficoAvisos.data.datasets[0].data = valores;

        graficoAvisos.update("none");
    }


    // ==========================================
    // 6. TRATAMENTO DE DADOS INDISPONÍVEIS
    // ==========================================

    function mostrarIndisponivel() {

        atualizarKpis({

            estado_smart: "Indeterminado",

            temperatura_maxima: null,

            temperatura_atual: null,

            estado_temperatura: "Indeterminado",

            horas_funcionamento: null
        });

        atualizarGraficoTemperatura([]);

        atualizarGraficoAvisos({
            criticos: 0,
            alertas: 0,
            parcial: true
        }, false);
    }


    // ==========================================
    // 7. BUSCAR DADOS DO PYTHON
    // ==========================================

    async function buscarDados() {

        try {

            const resposta = await fetch(
                "./data/saude-disco.json",
                {
                    cache: "no-store"
                }
            );

            if (!resposta.ok) {
                throw new Error("Dados indisponíveis");
            }

            const dados = await resposta.json();

            const ultimaCaptura = Date.parse(
                dados.ultima_captura
            );

            if (
                !Number.isFinite(ultimaCaptura) ||
                Date.now() - ultimaCaptura > 90000
            ) {

                throw new Error("Captura desatualizada");
            }

            atualizarKpis(dados);

            atualizarGraficoTemperatura(
                dados.historico_temperatura
            );

            const disponiveis =
                dados.estado_smart !== "Indeterminado" ||
                ["Normal", "Alerta", "Crítico"].includes(
                    dados.estado_temperatura
                );

            atualizarGraficoAvisos(
                dados.avisos,
                disponiveis
            );

        } catch (erro) {

            console.error(
                "Erro ao buscar dados de saúde:",
                erro
            );

            mostrarIndisponivel();
        }
    }


    // ==========================================
    // 8. INICIALIZAÇÃO
    // ==========================================

    buscarDados();

    setInterval(buscarDados, 5000);

});