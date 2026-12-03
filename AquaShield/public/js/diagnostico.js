var LIMIARES = { cpu: 80, ram: 80, disco: 90 };
var INTERVALO_ATUALIZACAO_MS = 10000;
var MAX_LEITURAS_TELA = 10;

var maquinaSelecionada = null;
var janelaSelecionada = "15m";
var graficoCruzamento = null;
var ultimaTelemetria = { leituras: [], picos: null };
var episodiosCarregados = [];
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

function escaparHtml(texto) {
    return String(texto === null || texto === undefined ? "" : texto)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function formatarDataHora(valor) {
    if (!valor) return "—";
    var d = new Date(valor);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("pt-BR") + " " +
        d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function toast(msg, tipo) {
    if (typeof exibirToast === "function") exibirToast(msg, tipo);
}

// ------------------------------------------------------------
// Requisições
// ------------------------------------------------------------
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

// ------------------------------------------------------------
// Máquinas
// ------------------------------------------------------------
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
            atualizarTudo();
            iniciarAtualizacaoAutomatica();
        })
        .catch(function (erro) {
            console.error(erro);
            select.innerHTML = '<option value="">Falha ao carregar máquinas</option>';
            toast("Não foi possível carregar as máquinas.", "erro");
        });
}

function atualizarTudo() {
    if (!maquinaSelecionada) return;
    carregarTelemetria();
    carregarEpisodios();
}

function iniciarAtualizacaoAutomatica() {
    if (temporizador) clearInterval(temporizador);
    temporizador = setInterval(carregarTelemetria, INTERVALO_ATUALIZACAO_MS);
}

// ------------------------------------------------------------
// Telemetria (CPU, RAM e Disco — sem média)
// ------------------------------------------------------------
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
        ? "Leituras exatas (sem média) · Última " + new Date(p.ultima_leitura).toLocaleTimeString("pt-BR")
        : "Leituras exatas (sem média) · Sem leituras na janela";

    var picoCpu = num(p.pico_cpu_pct);
    var picoRam = num(p.pico_ram_pct);
    var picoDisco = num(p.pico_disco_atividade_pct);
    var latDisco = num(p.pico_disco_latencia_ms);

    // CPU
    el("valorCpu").textContent = fmt(picoCpu, 1, "%");
    el("metaCpu").textContent = "Limiar " + LIMIARES.cpu + "% · I/O wait " + fmt(p.pico_cpu_iowait_pct, 1, "%");
    el("marcadorCpu").style.left = LIMIARES.cpu + "%";
    pintarKpi("Cpu", classificar(picoCpu, LIMIARES.cpu), picoCpu);

    // RAM
    el("valorRam").textContent = fmt(picoRam, 1, "%");
    el("metaRam").textContent = "Limiar " + LIMIARES.ram + "% · Swap " + fmt(p.pico_swap_pct, 1, "%");
    el("marcadorRam").style.left = LIMIARES.ram + "%";
    pintarKpi("Ram", classificar(picoRam, LIMIARES.ram), picoRam);

    // Disco
    el("valorDisco").textContent = fmt(picoDisco, 1, "%");
    el("metaDisco").textContent = "Limiar " + LIMIARES.disco + "% · Latência " + fmt(latDisco, 1, " ms");
    el("marcadorDisco").style.left = LIMIARES.disco + "%";
    pintarKpi("Disco", classificar(picoDisco, LIMIARES.disco), picoDisco);

    renderizarBanner(leituras, { cpu: picoCpu, ram: picoRam, disco: picoDisco });
    renderizarGrafico(leituras);
}

function renderizarBanner(leituras, picos) {
    var banner = el("bannerGargalo");
    var acima = 0;

    leituras.forEach(function (l) {
        if ((num(l.cpu_uso_pct) || 0) >= LIMIARES.cpu ||
            (num(l.ram_uso_pct) || 0) >= LIMIARES.ram ||
            (num(l.disco_atividade_pct) || 0) >= LIMIARES.disco) {
            acima++;
        }
    });

    el("qtdColetasAcima").textContent = acima + " de " + leituras.length;

    if (!leituras.length) {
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
        el("gargaloDesc").textContent = "O pico de " + candidatos[0].nome +
            " ultrapassou o limiar em " + acima + " das " + leituras.length + " leituras da janela.";
    } else {
        banner.className = "banner-gargalo normal";
        el("gargaloTag").textContent = "OPERAÇÃO NORMAL";
        el("gargaloTitulo").textContent = "Nenhum gargalo detectado";
        el("gargaloDesc").textContent = "CPU, RAM e Disco estão dentro dos limiares na janela selecionada.";
    }
}

// ------------------------------------------------------------
// Gráfico (janela deslizante de até 10 leituras reais)
// ------------------------------------------------------------
function renderizarGrafico(leituras) {
    var vazio = el("chartVazio");
    var legendas = {
        "15m": "últimos 15 min (até 10 leituras)",
        "1h": "última 1 hora (até 10 leituras)",
        "6h": "últimas 6 horas (até 10 leituras)",
        "24h": "últimas 24 horas (até 10 leituras)"
    };
    el("chartSubtitulo").textContent =
        "· valores exatos por coleta (sem média), " + (legendas[janelaSelecionada] || "últimas 10 leituras");

    var todas = leituras || [];
    vazio.classList.toggle("visivel", todas.length === 0);

    // Mantém no máximo 10 leituras; quando entra a 11ª, a 1ª sai
    var visiveis = todas.slice(-MAX_LEITURAS_TELA);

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

// ------------------------------------------------------------
// Episódios
// ------------------------------------------------------------
function carregarEpisodios() {
    if (!maquinaSelecionada) return;

    requisitar("/diagnostico/episodios/" + maquinaSelecionada)
        .then(function (lista) {
            episodiosCarregados = lista;
            renderizarEpisodios(lista);
        })
        .catch(function (erro) {
            console.error(erro);
            el("corpoEpisodios").innerHTML =
                '<tr><td colspan="6" class="tabela-vazia">Erro ao carregar episódios.</td></tr>';
        });
}

function classePill(status) {
    if (status === "Resolvido") return "resolvido";
    if (status === "Em investigação") return "investigacao";
    return "aberto";
}

function renderizarEpisodios(lista) {
    var corpo = el("corpoEpisodios");

    if (!lista.length) {
        corpo.innerHTML = '<tr><td colspan="6" class="tabela-vazia">Nenhum episódio registrado para esta máquina.</td></tr>';
        return;
    }

    corpo.innerHTML = lista.map(function (e) {
        return '<tr data-id="' + e.id + '">' +
            "<td>" + formatarDataHora(e.data_hora_inicio) + "</td>" +
            "<td>" + (e.data_hora_fim ? formatarDataHora(e.data_hora_fim) : "Em andamento") + "</td>" +
            "<td>" + escaparHtml(e.componente_principal) + "</td>" +
            "<td>" + escaparHtml(e.severidade) + "</td>" +
            '<td><span class="pill-status ' + classePill(e.status_investigacao) + '">' +
            escaparHtml(e.status_investigacao) + "</span></td>" +
            "<td>" + escaparHtml(e.diagnostico_analista || "—") + "</td>" +
            "</tr>";
    }).join("");

    Array.prototype.forEach.call(corpo.querySelectorAll("tr[data-id]"), function (tr) {
        tr.addEventListener("click", function () {
            var ep = episodiosCarregados.find(function (x) { return String(x.id) === tr.dataset.id; });
            if (ep) abrirModal(ep);
        });
    });
}

// ------------------------------------------------------------
// Modal de episódio
// ------------------------------------------------------------
function abrirModal(episodio) {
    var editando = !!episodio;
    el("modalEpisodioTitulo").textContent = editando ? "Inspecionar episódio" : "Registrar episódio";
    el("epId").value = editando ? episodio.id : "";
    el("epComponente").value = editando ? episodio.componente_principal : "RAM";
    el("epSeveridade").value = editando ? episodio.severidade : "Média";
    el("epStatus").value = editando ? episodio.status_investigacao : "Aberto";
    el("epCorrelacionados").value = editando ? (episodio.componentes_correlacionados || "") : "";
    el("epDiagnostico").value = editando ? (episodio.diagnostico_analista || "") : "";
    el("epEncerrarAgora").checked = false;
    el("btnExcluirEpisodio").hidden = !editando;
    el("modalEpisodio").hidden = false;
}

function fecharModal() {
    el("modalEpisodio").hidden = true;
}

function salvarEpisodio(evento) {
    evento.preventDefault();

    var id = el("epId").value;
    var corpo = {
        componente_principal: el("epComponente").value,
        componentes_correlacionados: el("epCorrelacionados").value.trim(),
        severidade: el("epSeveridade").value,
        status_investigacao: el("epStatus").value,
        diagnostico_analista: el("epDiagnostico").value.trim(),
        fk_usuario_analista: sessionStorage.ID_USUARIO ? Number(sessionStorage.ID_USUARIO) : null
    };

    var requisicao;
    if (id) {
        corpo.encerrar_agora = el("epEncerrarAgora").checked || corpo.status_investigacao === "Resolvido";
        requisicao = requisitar("/diagnostico/episodios/" + id, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo)
        });
    } else {
        corpo.fk_maquina = maquinaSelecionada;
        requisicao = requisitar("/diagnostico/episodios", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(corpo)
        });
    }

    requisicao
        .then(function (r) {
            toast(r.mensagem || "Episódio salvo.", "sucesso");
            fecharModal();
            carregarEpisodios();
        })
        .catch(function (erro) {
            console.error(erro);
            toast(erro.message || "Erro ao salvar episódio.", "erro");
        });
}

function excluirEpisodio() {
    var id = el("epId").value;
    if (!id) return;

    var executar = function () {
        requisitar("/diagnostico/episodios/" + id, { method: "DELETE" })
            .then(function (r) {
                toast(r.mensagem || "Episódio excluído.", "sucesso");
                fecharModal();
                carregarEpisodios();
            })
            .catch(function (erro) {
                console.error(erro);
                toast(erro.message || "Erro ao excluir episódio.", "erro");
            });
    };

    if (typeof confirmarAcao === "function") {
        confirmarAcao("Excluir episódio", "Deseja realmente excluir este episódio?", executar, "Excluir");
    } else if (confirm("Deseja realmente excluir este episódio?")) {
        executar();
    }
}

// ------------------------------------------------------------
// Gerar Relatório (baixa PDF + envia resumo para o Slack)
// ------------------------------------------------------------
function montarResumoSlack() {
    var p = ultimaTelemetria.picos || {};
    var host = el("selectMaquina").selectedOptions[0] ? el("selectMaquina").selectedOptions[0].textContent : "-";
    var analista = el("b_usuario") ? el("b_usuario").textContent : "Analista";
    var epAtivo = episodiosCarregados.find(function (e) { return !e.data_hora_fim; });

    var linhas = [
        "*AquaShield — Relatório de Diagnóstico (Analista)*",
        "*Máquina:* `" + host + "` | *Janela:* `" + janelaSelecionada + "` | *Analista:* " + analista,
        "*" + el("gargaloTag").textContent + ":* " + el("gargaloTitulo").textContent + " (" + el("qtdColetasAcima").textContent + " leituras acima do limiar)",
        "• *CPU (pico):* " + fmt(p.pico_cpu_pct, 1, "%") + " | *I/O wait:* " + fmt(p.pico_cpu_iowait_pct, 1, "%"),
        "• *RAM (pico):* " + fmt(p.pico_ram_pct, 1, "%") + " | *Swap:* " + fmt(p.pico_swap_pct, 1, "%"),
        "• *Disco (pico):* " + fmt(p.pico_disco_atividade_pct, 1, "%") + " | *Latência:* " + fmt(p.pico_disco_latencia_ms, 1, " ms")
    ];

    if (epAtivo) {
        linhas.push("• *Episódio em aberto:* " + epAtivo.componente_principal + " (" + epAtivo.severidade + ") — " + (epAtivo.diagnostico_analista || "Em investigação"));
    }

    return linhas.join("\n");
}

function gerarRelatorio() {
    if (!window.jspdf) {
        toast("Biblioteca de PDF não carregada.", "erro");
        return;
    }

    var doc = new window.jspdf.jsPDF();
    var p = ultimaTelemetria.picos || {};
    var host = el("selectMaquina").selectedOptions[0] ? el("selectMaquina").selectedOptions[0].textContent : "-";
    var analista = el("b_usuario") ? el("b_usuario").textContent : "Analista";
    var y = 18;

    doc.setFontSize(16);
    doc.text("AquaShield - Relatório de Diagnóstico", 14, y); y += 8;
    doc.setFontSize(10);
    doc.text("Máquina: " + host + "   |   Janela: " + janelaSelecionada +
        "   |   Analista: " + analista, 14, y); y += 6;
    doc.text("Gerado em: " + new Date().toLocaleString("pt-BR") +
        "   |   Metodologia: Leituras exatas (sem média)", 14, y); y += 8;
    doc.text(el("gargaloTitulo").textContent + " - " + el("gargaloDesc").textContent, 14, y, { maxWidth: 180 }); y += 12;

    var linhas = [
        "CPU (pico): " + fmt(p.pico_cpu_pct, 1, "%") + "  | I/O wait: " + fmt(p.pico_cpu_iowait_pct, 1, "%"),
        "RAM (pico): " + fmt(p.pico_ram_pct, 1, "%") + "  | Swap: " + fmt(p.pico_swap_pct, 1, "%"),
        "Disco (atividade): " + fmt(p.pico_disco_atividade_pct, 1, "%") + "  | Latência: " + fmt(p.pico_disco_latencia_ms, 1, " ms")
    ];
    linhas.forEach(function (l) { doc.text(l, 14, y); y += 6; });
    y += 4;

    var canvas = el("graficoCruzamento");
    if (canvas && ultimaTelemetria.leituras.length) {
        doc.addImage(canvas.toDataURL("image/png"), "PNG", 14, y, 180, 70);
        y += 78;
    }

    doc.setFontSize(12);
    doc.text("Episódios de gargalo", 14, y); y += 7;
    doc.setFontSize(9);
    episodiosCarregados.slice(0, 15).forEach(function (e) {
        if (y > 280) { doc.addPage(); y = 18; }
        doc.text(formatarDataHora(e.data_hora_inicio) + " | " + e.componente_principal + " | " +
            e.severidade + " | " + e.status_investigacao, 14, y); y += 5;
        if (e.diagnostico_analista) {
            var quebrado = doc.splitTextToSize(e.diagnostico_analista, 175);
            doc.text(quebrado, 18, y);
            y += 5 * quebrado.length;
        }
    });

    doc.save("diagnostico_" + host + ".pdf");

    // Envia o resumo para o Slack após baixar o PDF
    var mensagemSlack = montarResumoSlack();
    requisitar("/diagnostico/relatorio-slack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            idMaquina: maquinaSelecionada,
            hostname: host,
            janela: janelaSelecionada,
            mensagem: mensagemSlack
        })
    })
        .then(function () {
            toast("PDF baixado e relatório enviado ao Slack.", "sucesso");
        })
        .catch(function () {
            toast("PDF baixado com sucesso.", "sucesso");
        });
}

// ------------------------------------------------------------
// Estado vazio e inicialização
// ------------------------------------------------------------
function limparTela() {
    ultimaTelemetria = { leituras: [], picos: null };
    renderizarTelemetria(ultimaTelemetria);
    el("corpoEpisodios").innerHTML = '<tr><td colspan="6" class="tabela-vazia">Selecione uma máquina.</td></tr>';
}

document.addEventListener("DOMContentLoaded", function () {
    el("selectMaquina").addEventListener("change", function () {
        maquinaSelecionada = Number(this.value) || null;
        atualizarTudo();
    });

    Array.prototype.forEach.call(document.querySelectorAll(".btn-janela"), function (btn) {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".btn-janela").forEach(function (b) { b.classList.remove("ativo"); });
            btn.classList.add("ativo");
            janelaSelecionada = btn.dataset.janela;
            carregarTelemetria();
        });
    });

    el("btnNovoEpisodio").addEventListener("click", function () {
        if (!maquinaSelecionada) { toast("Selecione uma máquina primeiro.", "alerta"); return; }
        abrirModal(null);
    });
    el("btnFecharModal").addEventListener("click", fecharModal);
    el("btnCancelarModal").addEventListener("click", fecharModal);
    el("modalEpisodio").addEventListener("click", function (e) { if (e.target === this) fecharModal(); });
    el("formEpisodio").addEventListener("submit", salvarEpisodio);
    el("btnExcluirEpisodio").addEventListener("click", excluirEpisodio);
    el("btnGerarRelatorio").addEventListener("click", gerarRelatorio);

    carregarMaquinas();
});