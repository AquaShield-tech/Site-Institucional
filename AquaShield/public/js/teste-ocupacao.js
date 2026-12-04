
document.addEventListener("DOMContentLoaded", () => {

    // ==========================================
    // 1. DADOS SIMULADOS
    // ==========================================

    const armazenamento = {
        capacidadeTotalGB: 512,
        espacoUtilizadoGB: 327.68,

        historico: [
            { data: "01/11", utilizado: 270 },
            { data: "05/11", utilizado: 278 },
            { data: "09/11", utilizado: 285 },
            { data: "13/11", utilizado: 291 },
            { data: "17/11", utilizado: 302 },
            { data: "21/11", utilizado: 310 },
            { data: "25/11", utilizado: 319 },
            { data: "30/11", utilizado: 327.68 }
        ]
    };


    // ==========================================
    // 2. ELEMENTOS DO HTML
    // ==========================================

    const elementos = {

        utilizado: document.getElementById("usedValue"),
        utilizadoDetalhe: document.getElementById("usedDetail"),
        utilizadoStatus: document.getElementById("usedStatus"),
        utilizadoProgress: document.getElementById("usedProgress"),
        utilizadoVisual: document.getElementById("usedVisualLabel"),

        livre: document.getElementById("freeValue"),
        livreDetalhe: document.getElementById("freeDetail"),
        livreStatus: document.getElementById("freeStatus"),
        livreProgress: document.getElementById("freeProgress"),
        livreVisual: document.getElementById("freeVisualLabel"),

        total: document.getElementById("totalValue"),
        capacidadeDonut: document.getElementById("capacityDonut"),
        capacidadeDonutLabel: document.getElementById("capacityDonutLabel"),
        capacidadeVisual: document.getElementById("capacityVisualLabel"),

        previsao: document.getElementById("forecastValue"),
        previsaoDetalhe: document.getElementById("forecastDetail"),
        previsaoStatus: document.getElementById("forecastStatus"),
        previsaoSparkline: document.getElementById("forecastSparkline"),
        previsaoVisual: document.getElementById("forecastVisualLabel"),

        avisosAtencao: document.getElementById("warningsAttentionValue"),
        avisosCriticos: document.getElementById("warningsCriticalValue"),

        grafico: document.getElementById("occupancyChart")
    };


    // ==========================================
    // 3. FUNÇÕES AUXILIARES
    // ==========================================

    function formatarGB(valor) {
        return `${valor.toFixed(2).replace(".", ",")} GB`;
    }

    function formatarPercentual(valor) {
        return `${valor.toFixed(1).replace(".", ",")}%`;
    }

    function atualizarTexto(elemento, valor) {
        if (elemento) {
            elemento.textContent = valor;
        }
    }

    function limitarPercentual(valor) {
        return Math.max(0, Math.min(100, valor));
    }


    // ==========================================
    // 4. CÁLCULO DAS MÉTRICAS
    // ==========================================

    function calcularMetricas() {

        const total = armazenamento.capacidadeTotalGB;
        const utilizado = armazenamento.espacoUtilizadoGB;

        const livre = total - utilizado;

        const percentualUtilizado = (utilizado / total) * 100;
        const percentualLivre = (livre / total) * 100;


        // Espaço utilizado

        atualizarTexto(
            elementos.utilizado,
            formatarGB(utilizado)
        );

        atualizarTexto(
            elementos.utilizadoDetalhe,
            `${formatarPercentual(percentualUtilizado)} da capacidade total`
        );

        atualizarTexto(
            elementos.utilizadoStatus,
            "Demonstrativo"
        );


        // Espaço livre

        atualizarTexto(
            elementos.livre,
            formatarGB(livre)
        );

        atualizarTexto(
            elementos.livreDetalhe,
            `${formatarPercentual(percentualLivre)} disponível`
        );

        atualizarTexto(
            elementos.livreStatus,
            "Demonstrativo"
        );


        // Capacidade total

        atualizarTexto(
            elementos.total,
            formatarGB(total)
        );


        // Atualiza os desenhos das KPIs

        atualizarVisuais(
            percentualUtilizado,
            percentualLivre
        );


        // Previsão de esgotamento

        const diasRestantes = calcularPrevisao();


        // Quantidade de avisos

        calcularAvisos(percentualUtilizado, percentualLivre, diasRestantes);
    }


    // ==========================================
    // 5. ATUALIZAÇÃO DOS DESENHOS DAS KPIs
    // ==========================================

    function atualizarVisuais(percentualUtilizado, percentualLivre) {

        // Barra de espaço utilizado

        if (elementos.utilizadoProgress) {

            elementos.utilizadoProgress.style.width =
                `${limitarPercentual(percentualUtilizado)}%`;

        }

        atualizarTexto(
            elementos.utilizadoVisual,
            `${formatarPercentual(percentualUtilizado)} ocupado`
        );


        // Barra de espaço livre

        if (elementos.livreProgress) {

            elementos.livreProgress.style.width =
                `${limitarPercentual(percentualLivre)}%`;

        }

        atualizarTexto(
            elementos.livreVisual,
            `${formatarPercentual(percentualLivre)} disponível`
        );


        // Gráfico circular de capacidade

        if (elementos.capacidadeDonut) {

            elementos.capacidadeDonut.style.setProperty(
                "--used-percent",
                `${limitarPercentual(percentualUtilizado)}%`
            );

        }

        atualizarTexto(
            elementos.capacidadeDonutLabel,
            `${Math.round(percentualUtilizado)}%`
        );

        atualizarTexto(
            elementos.capacidadeVisual,
            `${formatarPercentual(percentualUtilizado)} utilizado / ${formatarPercentual(percentualLivre)} livre`
        );


        // Linha de tendência da previsão

        criarSparkline();
    }


    // ==========================================
    // 6. PREVISÃO DE ESGOTAMENTO
    // ==========================================

    function calcularPrevisao() {

        const historico = armazenamento.historico;

        if (historico.length < 2) {

            atualizarTexto(elementos.previsao, "Indisponível");

            atualizarTexto(
                elementos.previsaoDetalhe,
                "Dados históricos insuficientes"
            );

            atualizarTexto(elementos.previsaoStatus, "Sem dados");

            atualizarTexto(
                elementos.previsaoVisual,
                "Histórico insuficiente"
            );

            return null;
        }

        const primeiro = historico[0];
        const ultimo = historico[historico.length - 1];

        const crescimentoGB = ultimo.utilizado - primeiro.utilizado;

        const dias = 29;

        if (crescimentoGB <= 0) {

            atualizarTexto(elementos.previsao, "Indisponível");

            atualizarTexto(
                elementos.previsaoDetalhe,
                "Não foi identificado crescimento"
            );

            atualizarTexto(elementos.previsaoStatus, "Sem tendência");

            atualizarTexto(
                elementos.previsaoVisual,
                "Sem crescimento identificado"
            );

            return null;
        }

        const crescimentoDiario = crescimentoGB / dias;

        const espacoRestante =
            armazenamento.capacidadeTotalGB -
            armazenamento.espacoUtilizadoGB;

        const diasRestantes = Math.ceil(
            espacoRestante / crescimentoDiario
        );

        atualizarTexto(
            elementos.previsao,
            `${diasRestantes} dias`
        );

        atualizarTexto(
            elementos.previsaoDetalhe,
            `Crescimento médio de ${formatarGB(crescimentoDiario)} por dia`
        );

        atualizarTexto(
            elementos.previsaoStatus,
            "Estimativa"
        );

        atualizarTexto(
            elementos.previsaoVisual,
            `+${formatarGB(crescimentoDiario)} por dia`
        );

        return diasRestantes;
    }


    // ==========================================
    // 7. QUANTIDADE DE AVISOS
    // ==========================================

    function calcularAvisos(percentualUtilizado, percentualLivre, diasRestantes) {

        let atencao = 0;
        let criticos = 0;

        // Ocupação do armazenamento
        if (percentualUtilizado >= 90) {
            criticos++;
        } else if (percentualUtilizado >= 75) {
            atencao++;
        }

        // Espaço livre
        if (percentualLivre <= 5) {
            criticos++;
        } else if (percentualLivre <= 15) {
            atencao++;
        }

        // Previsão de esgotamento
        if (diasRestantes !== null) {
            if (diasRestantes <= 15) {
                criticos++;
            } else if (diasRestantes <= 30) {
                atencao++;
            }
        }

        atualizarTexto(elementos.avisosAtencao, String(atencao));
        atualizarTexto(elementos.avisosCriticos, String(criticos));
    }


    // ==========================================
    // 8. CRIAÇÃO DA LINHA DE TENDÊNCIA
    // ==========================================

    function criarSparkline() {

        const elemento = elementos.previsaoSparkline;
        const historico = armazenamento.historico;

        if (!elemento || historico.length < 2) {
            return;
        }

        const valores = historico.map(item => item.utilizado);

        const minimo = Math.min(...valores);
        const maximo = Math.max(...valores);

        const diferenca = maximo - minimo || 1;

        const largura = 240;
        const altura = 40;
        const margem = 4;

        const pontos = valores.map((valor, indice) => {

            const x = (indice / (valores.length - 1)) * largura;

            const y = altura - margem -
                ((valor - minimo) / diferenca) * (altura - margem * 2);

            return `${x},${y}`;

        });

        elemento.setAttribute("points", pontos.join(" "));
    }


    // ==========================================
    // 9. CRIAÇÃO DO GRÁFICO PRINCIPAL
    // ==========================================

    function criarGrafico() {

        if (!elementos.grafico) {
            console.error("Canvas occupancyChart não encontrado!");
            return;
        }

        if (typeof Chart === "undefined") {
            console.error("Chart.js não foi carregado!");
            return;
        }

        const contexto = elementos.grafico.getContext("2d");

        new Chart(contexto, {

            type: "line",

            data: {

                labels: armazenamento.historico.map(
                    item => item.data
                ),

                datasets: [{

                    label: "Espaço utilizado (GB)",

                    data: armazenamento.historico.map(
                        item => item.utilizado
                    ),

                    borderColor: "#1687a8",
                    backgroundColor: "rgba(22, 135, 168, 0.10)",

                    borderWidth: 3,
                    fill: true,
                    tension: 0.35,

                    pointRadius: 4,
                    pointHoverRadius: 6,

                    pointBackgroundColor: "#1687a8",
                    pointBorderColor: "#ffffff",
                    pointBorderWidth: 2

                }]

            },

            options: {

                responsive: true,
                maintainAspectRatio: false,

                interaction: {
                    intersect: false,
                    mode: "index"
                },

                plugins: {

                    legend: {
                        display: false
                    },

                    tooltip: {

                        callbacks: {

                            label: function(contexto) {

                                return `Utilizado: ${formatarGB(contexto.parsed.y)}`;

                            }

                        }

                    }

                },

                scales: {

                    y: {

                        beginAtZero: false,

                        title: {
                            display: true,
                            text: "Espaço utilizado (GB)"
                        },

                        ticks: {
                            callback: valor => `${valor} GB`
                        },

                        grid: {
                            color: "#edf1f4"
                        }

                    },

                    x: {

                        grid: {
                            display: false
                        }

                    }

                }

            }

        });

    }


    // ==========================================
    // 10. INICIALIZAÇÃO DO DASHBOARD
    // ==========================================

    calcularMetricas();

    criarGrafico();

    console.log(
        "AquaShield: Dashboard de ocupação demonstrativo iniciado!"
    );

});
