document.addEventListener("DOMContentLoaded", () => {

    // ==========================================
    // 1. DADOS DEMONSTRATIVOS
    // Futuramente serão recebidos pela API
    // ==========================================

    const avisosOcupacao = {
        criticos: 3,
        alertas: 9
    };

    const avisosSaude = {
        criticos: 2,
        alertas: 5
    };


    // ==========================================
    // 2. CORES PADRÃO AQUASHIELD
    // ==========================================

    const COR_CRITICO = "#dc2626";
    const COR_ALERTA = "#f59e0b";


    // ==========================================
    // 3. TEXTO CENTRAL DO GRÁFICO
    // ==========================================

    const textoCentro = {

        id: "textoCentro",

        afterDraw: function (chart) {

            const dados = chart.data.datasets[0].data;

            const totalAvisos = dados.reduce(
                (total, valor) => total + Number(valor || 0),
                0
            );

            const area = chart.chartArea;
            const ctx = chart.ctx;

            const x = (area.left + area.right) / 2;
            const y = (area.top + area.bottom) / 2;

            ctx.save();

            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            ctx.fillStyle = "#112d40";
            ctx.font = "600 28px Inter";

            ctx.fillText(totalAvisos, x, y - 8);

            ctx.fillStyle = "#6f8392";
            ctx.font = "400 12px Inter";

            ctx.fillText("avisos", x, y + 16);

            ctx.restore();
        }
    };


    // ==========================================
    // 4. CRIAÇÃO DO GRÁFICO DE ROSCA
    // ==========================================

    function criarGraficoAvisos(idCanvas, dados) {

        const canvas = document.getElementById(idCanvas);

        if (!canvas) {
            return;
        }

        if (typeof Chart === "undefined") {
            console.error("Chart.js não foi carregado.");
            return;
        }

        return new Chart(canvas, {

            type: "doughnut",

            data: {

                labels: ["Crítico", "Alerta"],

                datasets: [{

                    data: [
                        dados.criticos,
                        dados.alertas
                    ],

                    backgroundColor: [
                        COR_CRITICO,
                        COR_ALERTA
                    ],

                    borderWidth: 2,
                    borderColor: "#ffffff"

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

        });
    }


    // ==========================================
    // 5. INICIALIZAÇÃO DOS GRÁFICOS
    // ==========================================

    const graficoOcupacao = criarGraficoAvisos(
        "occupancyWarningsChart",
        avisosOcupacao
    );

    const graficoSaude = criarGraficoAvisos(
        "healthWarningsChart",
        avisosSaude
    );


    // ==========================================
    // 6. ATUALIZAÇÃO DOS DADOS
    // Preparado para futura integração com API
    // ==========================================

    function atualizarGraficoAvisos(grafico, dados) {

        if (!grafico) {
            return;
        }

        grafico.data.datasets[0].data = [
            Number(dados.criticos) || 0,
            Number(dados.alertas) || 0
        ];

        grafico.update();
    }

    console.log("AquaShield: gráficos de avisos iniciados!");

});