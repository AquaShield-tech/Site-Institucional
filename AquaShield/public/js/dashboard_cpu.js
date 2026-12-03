let graficoDecomposicao = null;
let graficoNucleos = null;
let graficoFrequencia = null;
let graficoDistribuicao = null;
let dashboardCpuIniciada = false;

// Recupera o ID da máquina pela URL (?id=) ou pelo sessionStorage
function obterIdMaquinaSelecionada() {
    const params = new URLSearchParams(window.location.search);
    const idUrl = params.get("id");

    if (idUrl) {
        sessionStorage.ID_MAQUINA_CPU = idUrl;
        return idUrl;
    }

    return sessionStorage.ID_MAQUINA_CPU || sessionStorage.ID_MAQUINA;
}

// Formata o texto do subtítulo dos gráficos temporais conforme o filtro escolhido
function obterTextoIntervalo(minutos) {
    if (Number(minutos) === 5) return "agrupado a cada 5 min";
    if (Number(minutos) === 60) return "agrupado a cada 1 h";
    return "agrupado a cada 30 min";
}

// ==========================================
// 2. INICIALIZAÇÃO DAS INSTÂNCIAS DO CHART.JS
// ==========================================
function inicializarGraficos() {
    // Gráfico 1: Área Empilhada — Decomposição do Tempo de CPU (%)
    const ctxDecomp = document.getElementById("grafico-decomposicao").getContext("2d");
    graficoDecomposicao = new Chart(ctxDecomp, {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "Aplicações (%)",
                    data: [],
                    borderColor: "#0d84b2",
                    backgroundColor: "rgba(13, 132, 178, 0.55)",
                    borderWidth: 1.5,
                    pointRadius: 3,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: "Sistema Operacional (%)",
                    data: [],
                    borderColor: "#0b3d6f",
                    backgroundColor: "rgba(14, 71, 169, 0.55)",
                    borderWidth: 1.5,
                    pointRadius: 3,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: "Espera por Disco/Rede (%)",
                    data: [],
                    borderColor: "#8fdee6",
                    backgroundColor: "rgba(134, 219, 235, 0.65)",
                    borderWidth: 1.5,
                    pointRadius: 3,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: "Capacidade Ociosa (%)",
                    data: [],
                    borderColor: "#94a3b8",
                    backgroundColor: "rgba(226, 232, 240, 0.45)",
                    borderWidth: 1,
                    pointRadius: 3,
                    fill: true,
                    tension: 0.3
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: { position: "top", labels: { boxWidth: 12, font: { size: 11 } } }
            },
            scales: {
                x: {
                    ticks: { autoSkip: false, maxRotation: 0, font: { size: 10 }, color: "#8294a2" },
                    grid: { display: false }
                },
                y: {
                    stacked: true,
                    min: 0,
                    max: 100,
                    ticks: { stepSize: 25, font: { size: 10 }, color: "#8294a2", callback: (v) => `${v}%` },
                    grid: { color: "#eef2f4" }
                }
            }
        }
    });

    // Gráfico 2: Barras — Distribuição de Carga por Núcleo Lógico (%)
    const ctxNucleos = document.getElementById("grafico-nucleos").getContext("2d");
    graficoNucleos = new Chart(ctxNucleos, {
        type: "bar",
        data: {
            labels: [],
            datasets: [{
                label: "Utilização (%)",
                data: [],
                backgroundColor: [],
                borderRadius: 6,
                maxBarThickness: 36
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: { label: (item) => `Carga: ${item.parsed.y}%` }
                }
            },
            scales: {
                x: { ticks: { font: { size: 11 }, color: "#506878" }, grid: { display: false } },
                y: {
                    min: 0,
                    max: 100,
                    ticks: { stepSize: 25, font: { size: 10 }, color: "#8294a2", callback: (v) => `${v}%` },
                    grid: { color: "#eef2f4" }
                }
            }
        }
    });

    // Gráfico 3: Linhas — Variação de Frequência Operacional (Atual, Mínima e Máxima em MHz)
    const ctxFreq = document.getElementById("grafico-frequencia").getContext("2d");
    graficoFrequencia = new Chart(ctxFreq, {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "Frequência Máxima (MHz)",
                    data: [],
                    borderColor: "rgba(214, 69, 69, 0.55)",
                    borderDash: [5, 5],
                    borderWidth: 1.5,
                    pointRadius: 3,
                    fill: false
                },
                {
                    label: "Frequência Atual (MHz)",
                    data: [],
                    borderColor: "#5b21b6",
                    backgroundColor: "rgba(91, 33, 182, 0.14)",
                    borderWidth: 2.5,
                    pointRadius: 3,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: "Frequência Mínima (MHz)",
                    data: [],
                    borderColor: "rgba(25, 169, 154, 0.65)",
                    borderDash: [4, 4],
                    borderWidth: 1.5,
                    pointRadius: 3,
                    fill: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: { position: "top", labels: { boxWidth: 12, font: { size: 11 } } }
            },
            scales: {
                x: {
                    ticks: { autoSkip: false, maxRotation: 0, font: { size: 10 }, color: "#8294a2" },
                    grid: { display: false }
                },
                y: {
                    beginAtZero: false,
                    ticks: { font: { size: 10 }, color: "#8294a2", callback: (v) => `${v} MHz` },
                    grid: { color: "#eef2f4" }
                }
            }
        }
    });

    // Gráfico 4: Rosca (Donut) — Proporção de Tempo por Nível de Carga
    const ctxDist = document.getElementById("grafico-distribuicao").getContext("2d");
    graficoDistribuicao = new Chart(ctxDist, {
        type: "doughnut",
        data: {
            labels: ["Normal (< 50%)", "Atenção (50% - 79%)", "Crítico (>= 80%)"],
            datasets: [{
                data: [0, 0, 0],
                backgroundColor: ["#19a99a", "#e9a23b", "#d64545"],
                borderWidth: 2,
                borderColor: "#ffffff"
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "62%",
            plugins: {
                legend: { position: "right", labels: { boxWidth: 12, font: { size: 11 } } },
                tooltip: {
                    callbacks: {
                        label: function (context) {
                            const total = context.dataset.data.reduce((a, b) => a + b, 0);
                            const valor = context.parsed;
                            const pct = total > 0 ? Math.round((valor / total) * 100) : 0;
                            return ` ${context.label}: ${valor} leituras (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
}

// ==========================================
// 3. RENDERIZAÇÃO DOS GRÁFICOS TEMPORAIS (10 PONTOS)
// ==========================================
function renderizarGraficoDecomposicao(historico) {
    const ultimas10 = Array.isArray(historico) ? historico.slice(-10) : [];

    graficoDecomposicao.data.labels = ultimas10.map((reg) => reg.horario);
    graficoDecomposicao.data.datasets[0].data = ultimas10.map((reg) => Number(reg.tempo_user));
    graficoDecomposicao.data.datasets[1].data = ultimas10.map((reg) => Number(reg.tempo_system));
    graficoDecomposicao.data.datasets[2].data = ultimas10.map((reg) => Number(reg.tempo_iowait));
    graficoDecomposicao.data.datasets[3].data = ultimas10.map((reg) => Number(reg.capacidade_ociosa));
    graficoDecomposicao.update("none");
}

function renderizarGraficoFrequencia(historico) {
    const ultimas10 = Array.isArray(historico) ? historico.slice(-10) : [];

    graficoFrequencia.data.labels = ultimas10.map((reg) => reg.horario);
    graficoFrequencia.data.datasets[0].data = ultimas10.map((reg) => Number(reg.frequencia_maxima));
    graficoFrequencia.data.datasets[1].data = ultimas10.map((reg) => Number(reg.frequencia_atual));
    graficoFrequencia.data.datasets[2].data = ultimas10.map((reg) => Number(reg.frequencia_minima));
    graficoFrequencia.update("none");
}

// Busca os 10 últimos blocos agrupados conforme o intervalo selecionado (5 min, 30 min ou 1 h)
function atualizarGraficoComFiltro(tipoGrafico, minutos) {
    const idMaquina = obterIdMaquinaSelecionada();
    if (!idMaquina) return;

    const textoPeriodo = obterTextoIntervalo(minutos);
    if (tipoGrafico === "decomposicao") {
        const sub = document.getElementById("subtitulo-decomposicao");
        if (sub) sub.textContent = `Divisão entre Aplicações, Sistema, Disco/Rede e Ocioso (${textoPeriodo})`;
    } else if (tipoGrafico === "frequencia") {
        const sub = document.getElementById("subtitulo-frequencia");
        if (sub) sub.textContent = `Estabilidade do clock (Atual, Mínima e Máxima) (${textoPeriodo})`;
    }

    fetch(`/cpu/historico/${idMaquina}?minutos=${minutos}`)
        .then(function (resposta) {
            if (!resposta.ok) return;
            return resposta.json();
        })
        .then(function (historicoFiltrado) {
            if (!historicoFiltrado) return;
            if (tipoGrafico === "decomposicao") {
                renderizarGraficoDecomposicao(historicoFiltrado);
            } else if (tipoGrafico === "frequencia") {
                renderizarGraficoFrequencia(historicoFiltrado);
            }
        })
        .catch(function (erro) {
            console.error(`Erro ao atualizar gráfico (${tipoGrafico}):`, erro);
        });
}

// ==========================================
// 4. ATUALIZAÇÃO CONTÍNUA DOS KPIS E GRÁFICOS
// ==========================================
function atualizarDashboardCpu() {
    const idMaquina = obterIdMaquinaSelecionada();
    if (!idMaquina) {
        window.location = "cpu_maquinas.html";
        return;
    }

    // Atualiza os gráficos temporais da esquerda respeitando seus seletores individuais
    const minDecomp = Number(document.getElementById("filtro-tempo-decomposicao")?.value || 30);
    const minFreq = Number(document.getElementById("filtro-tempo-frequencia")?.value || 30);
    atualizarGraficoComFiltro("decomposicao", minDecomp);
    atualizarGraficoComFiltro("frequencia", minFreq);

    // Atualiza os 4 KPIs, o gráfico de núcleos e o gráfico de estabilidade
    fetch(`/cpu/dashboard/${idMaquina}`)
        .then(function (resposta) {
            if (!resposta.ok) {
                console.error("Erro ao consultar dashboard CPU:", resposta.status);
                return;
            }
            return resposta.json();
        })
        .then(function (dados) {
            if (!dados) return;

            const kpis = dados.kpis || {};
            const historico = dados.historico || [];
            const dist = dados.distribuicao || {};

            // KPI 1: Frequência Mínima de Operação (alerta se ficar abaixo de 70% da máxima)
            const freqMinima = Number(kpis.frequencia_minima_operacao || 0);
            const freqRef = Number(kpis.frequencia_referencia || 0);
            const pisoIndicado = freqRef > 0 ? Math.round(freqRef * 0.70) : 0;

            const elFreq = document.getElementById("kpi-freq-media");
            const elDescFreq = document.getElementById("desc-freq-indicada");
            const elHoraFreq = document.getElementById("hora-freq-minima");

            if (elFreq) {
                elFreq.textContent = freqMinima > 0 ? Math.round(freqMinima) : "0";
                elFreq.classList.toggle("critico", freqMinima > 0 && pisoIndicado > 0 && freqMinima < pisoIndicado);
            }
            if (elDescFreq) {
                elDescFreq.textContent = pisoIndicado > 0 ? `Indicado: acima de ${pisoIndicado} MHz` : "Sem leituras recentes";
            }
            if (elHoraFreq) {
                const horarioFreq = kpis.horario_frequencia_minima;
                elHoraFreq.textContent = (freqMinima > 0 && horarioFreq) ? `Às ${horarioFreq}` : "Às --:--:--";
            }

            // KPI 2: Processos em Execução (alerta se ultrapassar o total de núcleos lógicos)
            const processosAtivos = Math.round(Number(kpis.fila_execucao_atual || 0));
            const nucleosLogicos = Number(kpis.nucleos_logicos || 0);
            const elFila = document.getElementById("kpi-load-avg");
            const elDescFila = document.getElementById("desc-load-nucleos");

            if (elFila) elFila.textContent = processosAtivos;

            if (nucleosLogicos > 0) {
                const acimaCapacidade = processosAtivos - nucleosLogicos;
                const excedeu = acimaCapacidade > 0;

                if (elDescFila) elDescFila.textContent = excedeu ? `${acimaCapacidade} acima da capacidade` : "Dentro da capacidade";
                if (elFila) elFila.classList.toggle("critico", excedeu);

                const badgeNucleos = document.getElementById("badge-nucleos");
                if (badgeNucleos) {
                    badgeNucleos.textContent = `${kpis.nucleos_fisicos} físicos / ${nucleosLogicos} lógicos`;
                }
            } else {
                if (elDescFila) elDescFila.textContent = "Dentro da capacidade";
                if (elFila) elFila.classList.remove("critico");
            }

            // KPI 3: Espera por Disco e Rede — P95 (limite saudável: 5.0%)
            const iowaitP95 = Number(kpis.iowait_p95 || 0);
            const elIowait = document.getElementById("kpi-iowait");
            if (elIowait) {
                elIowait.textContent = iowaitP95.toFixed(2);
                elIowait.classList.toggle("critico", iowaitP95 > 5.0);
            }

            // KPI 4: Eventos de Saturação (>= 80% nos últimos 30 minutos)
            const totalSaturacao = Number(kpis.total_eventos_saturacao || 0);
            const elSaturacao = document.getElementById("kpi-saturacao");
            if (elSaturacao) {
                elSaturacao.textContent = totalSaturacao;
                elSaturacao.classList.toggle("critico", totalSaturacao > 0);
            }

            // Gráfico 2: Carga individual por núcleo na última leitura
            if (historico.length > 0) {
                let listaNucleos = historico[historico.length - 1].utilizacao_por_nucleo;

                if (typeof listaNucleos === "string") {
                    try {
                        listaNucleos = JSON.parse(listaNucleos);
                    } catch (e) {
                        listaNucleos = [];
                    }
                }

                if (Array.isArray(listaNucleos)) {
                    graficoNucleos.data.labels = listaNucleos.map((_, idx) => `Núcleo ${idx + 1}`);
                    graficoNucleos.data.datasets[0].data = listaNucleos;
                    graficoNucleos.data.datasets[0].backgroundColor = listaNucleos.map((valor) => {
                        if (valor >= 80) return "#d64545";
                        if (valor >= 50) return "#e9a23b";
                        return "#0d84b2";
                    });
                    graficoNucleos.update("none");
                }
            }

            // Gráfico 4: Tempo por nível de carga
            graficoDistribuicao.data.datasets[0].data = [
                Number(dist.leituras_normais || 0),
                Number(dist.leituras_atencao || 0),
                Number(dist.leituras_criticas || 0)
            ];
            graficoDistribuicao.update("none");
        })
        .catch(function (erro) {
            console.error("Erro na atualização da dashboard CPU:", erro);
        });
}

// ==========================================
// 5. INICIALIZAÇÃO DA PÁGINA E EVENTOS
// ==========================================
function iniciarDashboardCpu() {
    if (dashboardCpuIniciada) return;

    const idMaquina = obterIdMaquinaSelecionada();
    const hostname = sessionStorage.HOSTNAME_MAQUINA_CPU;

    if (!idMaquina) {
        window.location = "cpu_maquinas.html";
        return;
    }

    if (typeof Chart === "undefined") {
        console.error("Chart.js ainda não carregou.");
        return;
    }

    dashboardCpuIniciada = true;

    const elTitulo = document.getElementById("titulo_maquina_cpu");
    if (elTitulo) {
        elTitulo.textContent = hostname
            ? `Análise de CPU — ${hostname}`
            : `Análise de CPU — Máquina #${idMaquina}`;
    }

    inicializarGraficos();

    // Atualiza imediatamente o gráfico correspondente ao trocar o seletor de intervalo
    document.getElementById("filtro-tempo-decomposicao")?.addEventListener("change", function () {
        atualizarGraficoComFiltro("decomposicao", this.value);
    });

    document.getElementById("filtro-tempo-frequencia")?.addEventListener("change", function () {
        atualizarGraficoComFiltro("frequencia", this.value);
    });

    atualizarDashboardCpu();
    setInterval(atualizarDashboardCpu, 5000);
}

// ==========================================
// 6. DISPARO DE RELATÓRIO PDF PARA O SLACK
// ==========================================
function enviarRelatorioParaSlack() {
    const idMaquina = obterIdMaquinaSelecionada();
    const btn = document.getElementById("btn-enviar-slack");
    if (!idMaquina || !btn) return;

    const textoOriginal = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<i class="bi bi-hourglass-split"></i> Gerando PDF...`;

    fetch(`/cpu/relatorio-slack/${idMaquina}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minutos: 30 })
    })
        .then(function (resposta) {
            if (!resposta.ok) throw new Error("Erro ao enviar relatório.");
            return resposta.json();
        })
        .then(function () {
            btn.innerHTML = `<i class="bi bi-check-circle"></i> Enviado ao Slack!`;
        })
        .catch(function (erro) {
            console.error(erro);
            btn.innerHTML = `<i class="bi bi-x-circle"></i> Falha no envio`;
        })
        .finally(function () {
            setTimeout(function () {
                btn.disabled = false;
                btn.innerHTML = textoOriginal;
            }, 3000);
        });
}