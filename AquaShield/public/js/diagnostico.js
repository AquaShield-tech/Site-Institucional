var LIMIARES = { cpu: 80, ram: 80, disco: 90, swapAlerta: 15 };
var INTERVALO_ATUALIZACAO_MS = 10000;
var MAX_LEITURAS_TELA = 10;

var maquinaSelecionada = null;
var janelaSelecionada = "15m";
var graficoCruzamento = null;
var ultimaTelemetria = { leituras: [], picos: null };
var resumoDiagnostico = { cpu: "", ram: "", disco: "" };
var temporizador = null;

function el(id) { return document.getElementById(id); }

function num(valor) {
    if (valor === null || valor === undefined || valor === "") return null;
    var n = Number(valor);
    return isNaN(n) ? null : n;
}

function fmt(valor, casas, sufixo) {
    var n = num(valor);
    if (n === null) return "N/D";
    return n.toFixed(casas === undefined ? 1 : casas) + (sufixo || "");
}

function formatarHora(valor) {
    if (!valor) return "--:--:--";
    var d = new Date(valor);
    if (isNaN(d.getTime())) return "--:--:--";
    return d.toLocaleTimeString("pt-BR");
}

function toast(msg, tipo) {
    if (typeof exibirToast === "function") exibirToast(msg, tipo);
}

function requisitar(url, opcoes) {
    return fetch(url, opcoes).then(function (resposta) {
        return resposta.json().catch(function () { return {}; }).then(function (corpo) {
            if (!resposta.ok) {
                throw new Error(corpo.erro || ("Erro " + resposta.status));
            }
            return corpo;
        });
    });
}

function carregarMaquinas() {
    var select = el("selectMaquina");
    var idEmpresa = sessionStorage.FK_EMPRESA;

    if (!idEmpresa) {
        select.innerHTML = '<option value="">Empresa não identificada na sessão</option>';
        return;
    }

    requisitar("/diagnostico/maquinas/" + idEmpresa)
        .then(function (maquinas) {
            if (!maquinas.length) {
                select.innerHTML = '<option value="">Nenhuma máquina cadastrada</option>';
                limparTela();
                return;
            }

            select.innerHTML = "";
            maquinas.forEach(function (m) {
                var opt = document.createElement("option");
                opt.value = m.id;
                opt.textContent = m.hostname;
                select.appendChild(opt);
            });

            var preferida = sessionStorage.ID_MAQUINA;
            var existe = maquinas.some(function (m) { return String(m.id) === String(preferida); });
            select.value = existe ? preferida : maquinas[0].id;
            maquinaSelecionada = Number(select.value);
            carregarTelemetria();
            iniciarAtualizacaoAutomatica();
        })
        .catch(function (erro) {
            console.error(erro);
            select.innerHTML = '<option value="">Falha ao carregar máquinas</option>';
            toast("Não foi possível carregar as máquinas.", "erro");
        });
}

function iniciarAtualizacaoAutomatica() {
    if (temporizador) clearInterval(temporizador);
    temporizador = setInterval(carregarTelemetria, INTERVALO_ATUALIZACAO_MS);
}

function carregarTelemetria() {
    if (!maquinaSelecionada) return;

    requisitar("/diagnostico/telemetria/" + maquinaSelecionada + "?janela=" + janelaSelecionada)
        .then(function (dados) {
            ultimaTelemetria = dados;
            renderizarTelemetria(dados);
        })
        .catch(function (erro) {
            console.error(erro);
            toast("Erro ao consultar telemetria.", "erro");
        });
}

function classificar(valor, limiar) {
    if (valor === null) return "neutro";
    if (valor >= limiar) return "critico";
    if (valor >= limiar * 0.8) return "alerta";
    return "ok";
}

var ROTULO_ESTADO = { ok: "Normal", alerta: "Atenção", critico: "Crítico", neutro: "—" };

function pintarKpi(prefixo, estado, percentual) {
    var badge = el("badge" + prefixo);
    var card = el("card" + prefixo);
    var barra = el("barra" + prefixo);

    badge.className = "kpi-badge " + estado;
    badge.textContent = ROTULO_ESTADO[estado];

    card.classList.remove("estado-critico", "estado-alerta");
    if (estado === "critico") card.classList.add("estado-critico");
    if (estado === "alerta") card.classList.add("estado-alerta");

    if (barra) {
        barra.className = "barra-preenchimento" + (estado === "critico" ? " critico" : estado === "alerta" ? " alerta" : "");
        barra.style.width = Math.max(0, Math.min(100, percentual || 0)) + "%";
    }
}

function renderizarTelemetria(dados) {
    var leituras = dados.leituras || [];
    var p = dados.picos || {};
    var total = num(p.total_leituras) || 0;

    el("subtituloLeitura").textContent = total > 0
        ? "Leituras exatas (sem média) · Última " + formatarHora(p.ultima_leitura)
        : "Leituras exatas (sem média) · Sem leituras na janela";

    var picoCpu = num(p.pico_cpu_pct);
    var picoRam = num(p.pico_ram_pct);
    var picoDisco = num(p.pico_disco_atividade_pct);
    var latDisco = num(p.pico_disco_latencia_ms);

    el("valorCpu").textContent = fmt(picoCpu, 1, "%");
    el("metaCpu").textContent = "Limiar " + LIMIARES.cpu + "% · I/O wait " + fmt(p.pico_cpu_iowait_pct, 1, "%");
    el("marcadorCpu").style.left = LIMIARES.cpu + "%";
    pintarKpi("Cpu", classificar(picoCpu, LIMIARES.cpu), picoCpu);

    el("valorRam").textContent = fmt(picoRam, 1, "%");
    el("metaRam").textContent = "Limiar " + LIMIARES.ram + "% · Swap " + fmt(p.pico_swap_pct, 1, "%");
    el("marcadorRam").style.left = LIMIARES.ram + "%";
    pintarKpi("Ram", classificar(picoRam, LIMIARES.ram), picoRam);

    el("valorDisco").textContent = fmt(picoDisco, 1, "%");
    el("metaDisco").textContent = "Limiar " + LIMIARES.disco + "% · Latência " + fmt(latDisco, 1, " ms");
    el("marcadorDisco").style.left = LIMIARES.disco + "%";
    pintarKpi("Disco", classificar(picoDisco, LIMIARES.disco), picoDisco);

    renderizarBanner(leituras, { cpu: picoCpu, ram: picoRam, disco: picoDisco });
    renderizarCorrelacao(leituras, p);
    renderizarGrafico(leituras);
}

function renderizarBanner(leituras, picos) {
    var banner = el("bannerGargalo");
    var acimaAlgum = 0;
    var total = leituras.length;

    leituras.forEach(function (l) {
        var cpu = num(l.cpu_uso_pct);
        var ram = num(l.ram_uso_pct);
        var disco = num(l.disco_atividade_pct);

        if ((cpu !== null && cpu >= LIMIARES.cpu) ||
            (ram !== null && ram >= LIMIARES.ram) ||
            (disco !== null && disco >= LIMIARES.disco)) {
            acimaAlgum++;
        }
    });

    el("qtdColetasAcima").textContent = acimaAlgum + " de " + total;

    if (!total) {
        banner.className = "banner-gargalo neutro";
        el("gargaloTag").textContent = "SEM DADOS";
        el("gargaloTitulo").textContent = "Nenhuma leitura na janela";
        el("gargaloDesc").textContent = "Verifique se o coletor Python está enviando dados desta máquina.";
        return;
    }

    var candidatos = [
        { nome: "CPU", razao: picos.cpu === null ? 0 : picos.cpu / LIMIARES.cpu },
        { nome: "Memória RAM", razao: picos.ram === null ? 0 : picos.ram / LIMIARES.ram },
        { nome: "Disco", razao: picos.disco === null ? 0 : picos.disco / LIMIARES.disco }
    ].sort(function (a, b) { return b.razao - a.razao; });

    if (candidatos[0].razao >= 1) {
        banner.className = "banner-gargalo alerta";
        el("gargaloTag").textContent = "GARGALO PREDOMINANTE";
        el("gargaloTitulo").textContent = candidatos[0].nome;
        el("gargaloDesc").textContent =
            acimaAlgum + " de " + total + " leituras tiveram pelo menos um componente acima do seu limiar. " +
            "O maior pico proporcional ao limite foi de " + candidatos[0].nome + ".";
    } else {
        banner.className = "banner-gargalo normal";
        el("gargaloTag").textContent = "OPERAÇÃO NORMAL";
        el("gargaloTitulo").textContent = "Nenhum gargalo detectado";
        el("gargaloDesc").textContent = "CPU, RAM e Disco estão dentro dos limiares na janela selecionada.";
    }
}

function pintarDiagItem(idCard, estado) {
    var card = el(idCard);
    if (!card) return;
    card.classList.remove("estado-critico", "estado-alerta");
    if (estado === "critico") card.classList.add("estado-critico");
    if (estado === "alerta") card.classList.add("estado-alerta");
}

function renderizarCorrelacao(leituras, picos) {
    if (!leituras || !leituras.length) {
        el("diagCpuHora").textContent = "Pico às --:--:--";
        el("diagCpuTexto").textContent = "Sem leituras na janela selecionada.";
        el("diagRamHora").textContent = "Pico às --:--:--";
        el("diagRamTexto").textContent = "Sem leituras na janela selecionada.";
        el("diagDiscoHora").textContent = "Pico às --:--:--";
        el("diagDiscoTexto").textContent = "Sem leituras na janela selecionada.";
        pintarDiagItem("diagCpu", "neutro");
        pintarDiagItem("diagRam", "neutro");
        pintarDiagItem("diagDisco", "neutro");
        resumoDiagnostico = { cpu: "Sem dados", ram: "Sem dados", disco: "Sem dados" };
        return;
    }

    var acimaCpu = 0, acimaRam = 0, acimaDisco = 0;
    var validasCpu = 0, validasRam = 0, validasDisco = 0;
    var maxCpu = -1, horaCpu = "--:--:--";
    var maxRam = -1, horaRam = "--:--:--";
    var maxDisco = -1, horaDisco = "--:--:--";

    leituras.forEach(function (l) {
        var c = num(l.cpu_uso_pct);
        var r = num(l.ram_uso_pct);
        var d = num(l.disco_atividade_pct);

        if (c !== null) {
            validasCpu++;
            if (c >= LIMIARES.cpu) acimaCpu++;
            if (c > maxCpu) { maxCpu = c; horaCpu = formatarHora(l.data_hora); }
        }
        if (r !== null) {
            validasRam++;
            if (r >= LIMIARES.ram) acimaRam++;
            if (r > maxRam) { maxRam = r; horaRam = formatarHora(l.data_hora); }
        }
        if (d !== null) {
            validasDisco++;
            if (d >= LIMIARES.disco) acimaDisco++;
            if (d > maxDisco) { maxDisco = d; horaDisco = formatarHora(l.data_hora); }
        }
    });

    var p = picos || {};

    el("diagCpuHora").textContent = maxCpu >= 0 ? "Pico às " + horaCpu : "Pico às --:--:--";
    var textoCpu = acimaCpu > 0
        ? acimaCpu + " de " + validasCpu + " leituras válidas acima de " + LIMIARES.cpu + "% (pico " + fmt(p.pico_cpu_pct, 1, "%") + ")."
        : "Sem violação de limiar (pico " + fmt(p.pico_cpu_pct, 1, "%") + " de " + LIMIARES.cpu + "%).";
    if (num(p.pico_cpu_iowait_pct) !== null) {
        textoCpu += " I/O wait máx.: " + fmt(p.pico_cpu_iowait_pct, 1, "%") + ".";
    }
    el("diagCpuTexto").textContent = textoCpu;
    pintarDiagItem("diagCpu", classificar(num(p.pico_cpu_pct), LIMIARES.cpu));

    el("diagRamHora").textContent = maxRam >= 0 ? "Pico às " + horaRam : "Pico às --:--:--";
    var textoRam = acimaRam > 0
        ? acimaRam + " de " + validasRam + " leituras válidas acima de " + LIMIARES.ram + "% (pico " + fmt(p.pico_ram_pct, 1, "%") + ")."
        : "Sem violação de limiar (pico " + fmt(p.pico_ram_pct, 1, "%") + " de " + LIMIARES.ram + "%).";
    if (num(p.pico_swap_pct) !== null && num(p.pico_swap_pct) >= LIMIARES.swapAlerta) {
        textoRam += " Pressão acompanhada de Swap em " + fmt(p.pico_swap_pct, 1, "%") + ".";
    } else if (num(p.pico_swap_pct) !== null) {
        textoRam += " Swap máx.: " + fmt(p.pico_swap_pct, 1, "%") + ".";
    }
    el("diagRamTexto").textContent = textoRam;
    pintarDiagItem("diagRam", classificar(num(p.pico_ram_pct), LIMIARES.ram));

    el("diagDiscoHora").textContent = maxDisco >= 0 ? "Pico às " + horaDisco : "Pico às --:--:--";
    var textoDisco = acimaDisco > 0
        ? acimaDisco + " de " + validasDisco + " leituras válidas acima de " + LIMIARES.disco + "% (atividade " + fmt(p.pico_disco_atividade_pct, 1, "%") + ")."
        : "Sem gargalo de I/O (atividade " + fmt(p.pico_disco_atividade_pct, 1, "%") + " · latência " + fmt(p.pico_disco_latencia_ms, 1, " ms") + ").";
    if (num(p.pico_disco_uso_pct) !== null) {
        textoDisco += " Ocupação: " + fmt(p.pico_disco_uso_pct, 1, "%") + ".";
    }
    el("diagDiscoTexto").textContent = textoDisco;
    pintarDiagItem("diagDisco", classificar(num(p.pico_disco_atividade_pct), LIMIARES.disco));

    resumoDiagnostico = {
        cpu: "Pico às " + horaCpu + " — " + textoCpu,
        ram: "Pico às " + horaRam + " — " + textoRam,
        disco: "Pico às " + horaDisco + " — " + textoDisco
    };
}

function renderizarGrafico(leituras) {
    var vazio = el("chartVazio");
    var legendas = {
        "15m": "últimos 15 min (até 10 leituras)",
        "1h": "última 1 hora (até 10 leituras)",
        "6h": "últimas 6 horas (até 10 leituras)",
        "24h": "últimas 24 horas (até 10 leituras)"
    };
    var todas = leituras || [];
    var visiveis = todas.slice(-MAX_LEITURAS_TELA);
    el("chartSubtitulo").textContent =
        "· valores exatos por coleta (sem média) · exibindo " + visiveis.length +
        " de " + todas.length + " leituras do período (" +
        (legendas[janelaSelecionada] || "últimas 10 leituras") + ")";

    vazio.classList.toggle("visivel", todas.length === 0);

    var rotulos = visiveis.map(function (l) {
        var d = new Date(l.data_hora);
        if (isNaN(d.getTime())) return "—";
        return janelaSelecionada === "24h" || janelaSelecionada === "6h"
            ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
            : d.toLocaleTimeString("pt-BR");
    });

    var series = [
        { label: "CPU (%)", cor: "#0d84b2", dados: visiveis.map(function (l) { return num(l.cpu_uso_pct); }) },
        { label: "RAM (%)", cor: "#ea580c", dados: visiveis.map(function (l) { return num(l.ram_uso_pct); }) },
        { label: "Disco (%)", cor: "#475569", dados: visiveis.map(function (l) { return num(l.disco_atividade_pct); }) }
    ];

    if (typeof Chart === "undefined") return;

    if (graficoCruzamento) {
        graficoCruzamento.data.labels = rotulos;
        series.forEach(function (s, i) { graficoCruzamento.data.datasets[i].data = s.dados; });
        graficoCruzamento.update("none");
        return;
    }

    graficoCruzamento = new Chart(el("graficoCruzamento"), {
        type: "line",
        data: {
            labels: rotulos,
            datasets: series.map(function (s) {
                return {
                    label: s.label,
                    data: s.dados,
                    borderColor: s.cor,
                    backgroundColor: s.cor,
                    borderWidth: 2,
                    pointRadius: 2.5,
                    tension: 0.25,
                    spanGaps: false
                };
            })
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "index", intersect: false },
            plugins: { legend: { display: false } },
            scales: {
                y: { min: 0, max: 100, ticks: { callback: function (v) { return v + "%"; } } },
                x: { ticks: { maxTicksLimit: 10 } }
            }
        }
    });
}

function montarResumoSlack() {
    var p = ultimaTelemetria.picos || {};
    var host = el("selectMaquina").selectedOptions[0] ? el("selectMaquina").selectedOptions[0].textContent : "-";
    var analista = el("b_usuario") ? el("b_usuario").textContent : "Analista";

    return [
        "*AquaShield — Relatório Técnico de Diagnóstico e Gargalos (Analista)*",
        "*Máquina:* `" + host + "` | *Janela:* `" + janelaSelecionada + "` | *Analista:* " + analista,
        "*" + el("gargaloTag").textContent + ":* " + el("gargaloTitulo").textContent +
        " (" + el("qtdColetasAcima").textContent + " leituras acima do limiar · sem média)",
        "• *CPU:* " + resumoDiagnostico.cpu,
        "• *Memória RAM:* " + resumoDiagnostico.ram,
        "• *Disco:* " + resumoDiagnostico.disco + " (ocupação " + fmt(p.pico_disco_uso_pct, 1, "%") + ")"
    ].join("\n");
}

// Monta o PDF do relatório com os dados que estão na tela. Retorna { doc, host, nomeArquivo } ou null.
function montarPdf() {
    if (!window.jspdf) {
        toast("Biblioteca de PDF não carregada.", "erro");
        return null;
    }

    if (!maquinaSelecionada) {
        toast("Selecione uma máquina para gerar o relatório.", "erro");
        return null;
    }

    var doc = new window.jspdf.jsPDF();
    var p = ultimaTelemetria.picos || {};
    var host = el("selectMaquina").selectedOptions[0] ? el("selectMaquina").selectedOptions[0].textContent : "-";
    var analista = el("b_usuario") ? el("b_usuario").textContent : "Analista";
    var y = 16;

    doc.setFontSize(15);
    doc.text("AquaShield - Relatório Técnico de Diagnóstico e Gargalos", 14, y); y += 7;
    doc.setFontSize(9.5);
    doc.text("Máquina: " + host + "   |   Janela: " + janelaSelecionada + "   |   Analista: " + analista, 14, y); y += 5;
    doc.text("Emitido em: " + new Date().toLocaleString("pt-BR") + "   |   Critério: Leituras exatas e picos (sem média)", 14, y); y += 8;

    doc.setFontSize(11);
    doc.text("1. Diagnóstico Geral: " + el("gargaloTitulo").textContent, 14, y); y += 5;
    doc.setFontSize(9.5);
    var descLinhas = doc.splitTextToSize(el("gargaloDesc").textContent, 180);
    doc.text(descLinhas, 14, y); y += 5 * descLinhas.length + 3;

    doc.setFontSize(11);
    doc.text("2. Identificação e Correlação por Componente", 14, y); y += 6;
    doc.setFontSize(9.5);
    [
        "CPU: " + resumoDiagnostico.cpu,
        "Memória RAM: " + resumoDiagnostico.ram,
        "Disco: " + resumoDiagnostico.disco
    ].forEach(function (linha) {
        var quebrado = doc.splitTextToSize(linha, 180);
        doc.text(quebrado, 14, y);
        y += 5 * quebrado.length + 1;
    });
    y += 2;

    var canvas = el("graficoCruzamento");
    if (canvas && ultimaTelemetria.leituras.length) {
        doc.setFontSize(11);
        doc.text("3. Cruzamento Temporal (Últimas 10 Leituras Exatas)", 14, y); y += 4;
        doc.addImage(canvas.toDataURL("image/png"), "PNG", 14, y, 180, 62);
        y += 68;
    }

    doc.setFontSize(11);
    doc.text("4. Amostra das Leituras Plotadas", 14, y); y += 5;
    doc.setFontSize(8.5);
    var amostra = (ultimaTelemetria.leituras || []).slice(-MAX_LEITURAS_TELA);
    amostra.forEach(function (l) {
        if (y > 282) { doc.addPage(); y = 16; }
        doc.text(
            formatarHora(l.data_hora) +
            "  |  CPU: " + fmt(l.cpu_uso_pct, 1, "%") +
            "  |  RAM: " + fmt(l.ram_uso_pct, 1, "%") +
            " (Swap: " + fmt(l.swap_uso_pct, 1, "%") + ")" +
            "  |  Disco ativ.: " + fmt(l.disco_atividade_pct, 1, "%") +
            " (Uso: " + fmt(l.disco_uso_pct, 1, "%") + ")",
            14, y
        );
        y += 4.5;
    });

    return { doc: doc, host: host, nomeArquivo: "diagnostico_" + host + ".pdf" };
}

function gerarRelatorio() {
    var pdf = montarPdf();
    if (!pdf) return;

    pdf.doc.save(pdf.nomeArquivo);
    toast("PDF baixado com sucesso.", "sucesso");
}

function enviarSlack() {
    var botao = el("btnEnviarSlack");
    var pdf = montarPdf();
    if (!pdf) return;

    botao.disabled = true;
    botao.classList.add("enviando");

    var url = "/diagnostico/relatorio-slack" +
        "?mensagem=" + encodeURIComponent(montarResumoSlack()) +
        "&arquivo=" + encodeURIComponent(pdf.nomeArquivo);

    requisitar(url, {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: pdf.doc.output("blob")
    })
        .then(function (resposta) {
            toast(resposta.mensagem || "Relatório enviado ao Slack.", "sucesso");
        })
        .catch(function (erro) {
            toast(erro.message || "Não foi possível enviar para o Slack.", "erro");
        })
        .finally(function () {
            botao.disabled = false;
            botao.classList.remove("enviando");
        });
}

function limparTela() {
    ultimaTelemetria = { leituras: [], picos: null };
    renderizarTelemetria(ultimaTelemetria);
}


document.addEventListener("DOMContentLoaded", function () {
    el("selectMaquina").addEventListener("change", function () {
        maquinaSelecionada = Number(this.value) || null;
        carregarTelemetria();
    });

    Array.prototype.forEach.call(document.querySelectorAll(".btn-janela"), function (btn) {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".btn-janela").forEach(function (b) {
                b.classList.remove("ativo");
            });

            btn.classList.add("ativo");
            janelaSelecionada = btn.dataset.janela;
            carregarTelemetria();
        });
    });

    var btnGerar = el("btnGerarRelatorio");
    if (btnGerar) {
        btnGerar.addEventListener("click", gerarRelatorio);
    }

    var btnSlack = el("btnEnviarSlack");
    if (btnSlack) {
        btnSlack.addEventListener("click", enviarSlack);
    }

    carregarMaquinas();
});