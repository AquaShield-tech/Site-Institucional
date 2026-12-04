/* Visão Geral do Gestor — geração do resumo em PDF (jsPDF).
   Usa os dados da última carga da tela (dadosAtuais) e funções de visao_gestor.js. */

const PDF_COR = {
    escuro: [7, 52, 66],
    azul: [13, 132, 178],
    ciano: [70, 189, 216],
    claro: [232, 245, 249],
    texto: [17, 45, 64],
    suave: [111, 131, 146],
    borda: [224, 231, 235],
    ok: [22, 163, 74],
    alerta: [245, 158, 11],
    critico: [220, 38, 38]
};

const PDF_ROTULO_PERIODO = {
    'rt': 'Tempo real (últimos 5 minutos)',
    '1h': 'Última hora',
    '6h': 'Últimas 6 horas',
    '24h': 'Últimas 24 horas',
    '7d': 'Últimos 7 dias',
    '30d': 'Últimos 30 dias'
};

const PDF_PAGINA = { largura: 210, altura: 297, margem: 14, rodape: 16 };

function pdfCarregarLogo() {
    return new Promise(function (resolve) {
        const img = new Image();

        img.onload = function () {
            try {
                const w = img.naturalWidth;
                const h = img.naturalHeight;
                if (!w || !h) return resolve(null);

                const canvas = document.createElement('canvas');
                canvas.width = w * 3;
                canvas.height = h * 3;
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve({ data: canvas.toDataURL('image/png'), proporcao: w / h });
            } catch (erro) {
                resolve(null);
            }
        };

        img.onerror = function () { resolve(null); };
        img.src = encodeURI('assets/icon/LOGO .svg');
    });
}

function pdfAjustarTexto(doc, texto, larguraMax) {
    let t = String(texto);
    if (doc.getTextWidth(t) <= larguraMax) return t;
    while (t.length > 1 && doc.getTextWidth(t + '...') > larguraMax) t = t.slice(0, -1);
    return t + '...';
}

function pdfNomeArquivo() {
    const d = new Date();
    return 'visao-geral-gestor_' + d.getFullYear() + '-' + doisDigitos(d.getMonth() + 1) + '-' +
        doisDigitos(d.getDate()) + '_' + doisDigitos(d.getHours()) + doisDigitos(d.getMinutes()) + '.pdf';
}

function pdfSituacao(infra) {
    const offline = Math.max(infra.maquinas_total - infra.maquinas_online, 0);

    if (infra.maquinas_total === 0) {
        return { nivel: 'alerta', texto: 'Nenhuma máquina cadastrada' };
    }
    if (infra.maquinas_online === 0) {
        return { nivel: 'critico', texto: 'Nenhuma máquina enviando dados' };
    }
    if (infra.processos_criticos > 0) {
        return { nivel: 'critico', texto: 'Processos críticos detectados' };
    }
    if (infra.alertas_ativos > 0 || offline > 0) {
        return {
            nivel: 'alerta',
            texto: offline > 0 ? 'Atenção: ' + offline + ' máquina(s) offline' : 'Atenção: alertas ativos'
        };
    }
    return { nivel: 'ok', texto: 'Infraestrutura operando normalmente' };
}

function pdfMontar(dados, logo) {
    const jsPDF = window.jspdf.jsPDF;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

    const M = PDF_PAGINA.margem;
    const LARG = PDF_PAGINA.largura - M * 2;
    const LIMITE_Y = PDF_PAGINA.altura - PDF_PAGINA.rodape;
    let y = M;

    function cor(tipo, c) {
        if (tipo === 'fill') doc.setFillColor(c[0], c[1], c[2]);
        else if (tipo === 'draw') doc.setDrawColor(c[0], c[1], c[2]);
        else doc.setTextColor(c[0], c[1], c[2]);
    }

    function texto(t, x, yy, tamanho, negrito, c, opcoes) {
        doc.setFont('helvetica', negrito ? 'bold' : 'normal');
        doc.setFontSize(tamanho);
        cor('text', c);
        doc.text(String(t), x, yy, opcoes || {});
    }

    // texto que cabe em larguraMax (mede com a mesma fonte usada para desenhar)
    function textoAjustado(t, x, yy, tamanho, negrito, c, larguraMax) {
        doc.setFont('helvetica', negrito ? 'bold' : 'normal');
        doc.setFontSize(tamanho);
        texto(pdfAjustarTexto(doc, t, larguraMax), x, yy, tamanho, negrito, c);
    }

    function garantirEspaco(altura) {
        if (y + altura > LIMITE_Y) {
            doc.addPage();
            y = M;
        }
    }

    function secao(titulo, altura) {
        garantirEspaco(altura || 20);
        cor('fill', PDF_COR.azul);
        doc.rect(M, y - 4, 1.4, 5.5, 'F');
        texto(titulo, M + 4, y, 11, true, PDF_COR.escuro);
        y += 6;
    }

    /* ---------- Cabeçalho ---------- */
    if (logo) {
        const alturaLogo = 12;
        doc.addImage(logo.data, 'PNG', M, y - 2, alturaLogo * logo.proporcao, alturaLogo);
    } else {
        texto('AquaShield', M, y + 6, 18, true, PDF_COR.azul);
    }

    texto('Visão Geral do Gestor', M + LARG, y + 3, 16, true, PDF_COR.escuro, { align: 'right' });
    texto('Resumo de consumo e disponibilidade da infraestrutura', M + LARG, y + 9, 8.5, false, PDF_COR.suave, { align: 'right' });

    y += 15;
    cor('draw', PDF_COR.azul);
    doc.setLineWidth(0.6);
    doc.line(M, y, M + LARG, y);
    y += 6;

    const agora = new Date();
    const geradoEm = doisDigitos(agora.getDate()) + '/' + doisDigitos(agora.getMonth() + 1) + '/' + agora.getFullYear() +
        ' ' + doisDigitos(agora.getHours()) + ':' + doisDigitos(agora.getMinutes());

    texto('Período: ' + (PDF_ROTULO_PERIODO[dados.periodo] || dados.periodo), M, y, 9, true, PDF_COR.texto);
    texto('Dados de ' + dados.kpis.atualizado_data + ' ' + String(dados.kpis.atualizado_hora).slice(0, dados.periodo === 'rt' ? 8 : 5), M + 62, y, 9, false, PDF_COR.suave);
    texto('Gerado em ' + geradoEm + (sessionStorage.NOME_USUARIO ? ' por ' + sessionStorage.NOME_USUARIO : ''),
        M + LARG, y, 9, false, PDF_COR.suave, { align: 'right' });
    y += 9;

    /* ---------- KPIs ---------- */
    const k = dados.kpis;
    const cartoes = [
        {
            titulo: 'Uso mediano de CPU',
            valor: k.cpu_atual === null ? '--' : fmt(k.cpu_atual, 1) + '%',
            delta: variacao(k.cpu_atual, k.cpu_anterior)
        },
        {
            titulo: 'Uso mediano de RAM',
            valor: k.ram_atual === null ? '--' : fmt(k.ram_atual, 1) + '%',
            delta: variacao(k.ram_atual, k.ram_anterior)
        },
        {
            titulo: 'Processos ativos',
            valor: fmt(k.processos_ativos, 0),
            delta: variacao(k.processos_mediana_atual, k.processos_mediana_anterior)
        },
        {
            titulo: 'Máquinas monitoradas',
            valor: fmt(k.maquinas_monitoradas, 0),
            extra: dados.infra.maquinas_online + ' online'
        }
    ];

    const gap = 4;
    const larguraCartao = (LARG - gap * 3) / 4;

    cartoes.forEach(function (c, i) {
        const x = M + i * (larguraCartao + gap);

        cor('fill', [255, 255, 255]);
        cor('draw', PDF_COR.borda);
        doc.setLineWidth(0.3);
        doc.roundedRect(x, y, larguraCartao, 24, 2, 2, 'FD');

        cor('fill', PDF_COR.azul);
        doc.rect(x, y + 4, 1, 16, 'F');

        texto(c.titulo, x + 4, y + 7, 8, false, PDF_COR.suave);
        texto(c.valor, x + 4, y + 16, 16, true, PDF_COR.escuro);

        if (c.delta !== undefined && c.delta !== null) {
            const arred = Math.round(c.delta * 10) / 10;
            const subiu = arred > 0;
            const cd = arred === 0 ? PDF_COR.suave : (subiu ? PDF_COR.critico : PDF_COR.ok);
            const sinal = arred > 0 ? '+' : (arred < 0 ? '-' : '');
            texto(sinal + fmt(Math.abs(arred), 1) + '% vs. período anterior', x + 4, y + 21.5, 6.5, false, cd);
        } else if (c.extra) {
            texto(c.extra, x + 4, y + 21.5, 6.5, false, PDF_COR.suave);
        }
    });

    y += 24 + 9;

    /* ---------- Resumo da infraestrutura ---------- */
    secao('Disponibilidade da infraestrutura', 48);

    const infra = dados.infra;
    const altInfra = 40;

    cor('fill', [255, 255, 255]);
    cor('draw', PDF_COR.borda);
    doc.roundedRect(M, y, LARG, altInfra, 2, 2, 'FD');

    // disponibilidade com barra de progresso
    const disp = Math.max(0, Math.min(100, infra.disponibilidade));
    const corDisp = disp >= 100 ? PDF_COR.ok : (disp >= 50 ? PDF_COR.alerta : PDF_COR.critico);

    texto(fmt(infra.disponibilidade, 1) + '%', M + 6, y + 16, 22, true, corDisp);
    texto('Disponibilidade (' + infra.maquinas_online + ' de ' + infra.maquinas_total + ' máquinas online)', M + 6, y + 22, 7.5, false, PDF_COR.suave);

    cor('fill', PDF_COR.borda);
    doc.roundedRect(M + 6, y + 27, 56, 3, 1.5, 1.5, 'F');
    if (disp > 0) {
        cor('fill', corDisp);
        doc.roundedRect(M + 6, y + 27, Math.max(56 * disp / 100, 3), 3, 1.5, 1.5, 'F');
    }

    cor('draw', PDF_COR.borda);
    doc.line(M + 72, y + 5, M + 72, y + altInfra - 5);

    const linhas = [
        {
            nome: 'Máquinas online',
            valor: infra.maquinas_online + ' / ' + infra.maquinas_total,
            cor: infra.maquinas_total === 0 ? PDF_COR.alerta :
                (infra.maquinas_online === infra.maquinas_total ? PDF_COR.ok :
                    (infra.maquinas_online === 0 ? PDF_COR.critico : PDF_COR.alerta))
        },
        {
            nome: 'Alertas ativos',
            valor: String(infra.alertas_ativos),
            cor: infra.alertas_ativos === 0 ? PDF_COR.ok : PDF_COR.alerta
        },
        {
            nome: 'Processos críticos',
            valor: String(infra.processos_criticos),
            cor: infra.processos_criticos === 0 ? PDF_COR.ok : PDF_COR.critico
        }
    ];

    linhas.forEach(function (l, i) {
        const ly = y + 10 + i * 7.5;
        cor('fill', l.cor);
        doc.circle(M + 80, ly - 1, 1.2, 'F');
        texto(l.nome, M + 85, ly, 9, false, PDF_COR.texto);
        texto(l.valor, M + 130, ly, 9, true, PDF_COR.texto);
    });

    const sit = pdfSituacao(infra);
    const corSit = sit.nivel === 'ok' ? PDF_COR.ok : (sit.nivel === 'alerta' ? PDF_COR.alerta : PDF_COR.critico);
    const fundoSit = sit.nivel === 'ok' ? [231, 246, 236] : (sit.nivel === 'alerta' ? [254, 243, 220] : [253, 232, 232]);

    cor('fill', fundoSit);
    doc.roundedRect(M + 80, y + 31, LARG - 86, 6, 1.5, 1.5, 'F');
    texto(sit.texto, M + 83, y + 35, 8, true, corSit);

    y += altInfra + 9;

    /* ---------- Últimos alertas ---------- */
    const alertas = dados.alertas || [];
    secao('Últimos alertas', 30);

    cor('fill', PDF_COR.claro);
    doc.roundedRect(M, y, LARG, 7, 1.5, 1.5, 'F');
    texto('Quando', M + 3, y + 4.8, 8, true, PDF_COR.escuro);
    texto('Máquina', M + 30, y + 4.8, 8, true, PDF_COR.escuro);
    texto('Componente', M + 82, y + 4.8, 8, true, PDF_COR.escuro);
    texto('Nível', M + 108, y + 4.8, 8, true, PDF_COR.escuro);
    texto('Detalhe', M + 130, y + 4.8, 8, true, PDF_COR.escuro);
    y += 7;

    if (!alertas.length) {
        texto('Nenhum alerta no período.', M + 3, y + 7, 9, false, PDF_COR.suave);
        y += 14;
    } else {
        alertas.forEach(function (a) {
            garantirEspaco(8);
            const critico = a.nivel === 'Crítico';
            const ocorrencias = Number(a.ocorrencias) || 1;

            textoAjustado(a.data_hora, M + 3, y + 6, 8, false, PDF_COR.texto, 24);
            textoAjustado(a.maquina, M + 30, y + 6, 8.5, false, PDF_COR.texto, 48);
            texto(String(a.componente || '').toUpperCase(), M + 82, y + 6, 8, true, PDF_COR.azul);
            texto(a.nivel, M + 108, y + 6, 8, true, critico ? PDF_COR.critico : [180, 83, 9]);
            textoAjustado(fmt(a.valor, 1) + '% (limite ' + fmt(a.limite, 0) + '%) - ' + ocorrencias +
                (ocorrencias === 1 ? ' ocorrência' : ' ocorrências'), M + 130, y + 6, 7.5, false, PDF_COR.suave, LARG - 130 - 2);

            cor('draw', PDF_COR.borda);
            doc.setLineWidth(0.2);
            doc.line(M, y + 8.5, M + LARG, y + 8.5);
            y += 9;
        });
        y += 4;
    }

    /* ---------- Mapa de calor (CPU e RAM) ---------- */
    secao('Mapa de calor de processos', 112);

    ['cpu', 'ram'].forEach(function (metrica) {
        const rotulo = metrica === 'cpu' ? 'Consumo de CPU por processo' : 'Consumo de memória RAM por processo';
        const alturaMapa = 46;

        garantirEspaco(alturaMapa + 8);
        texto(rotulo, M, y, 8.5, true, PDF_COR.texto);
        y += 3;

        const itens = montarItensMapa(metrica).itens;

        if (!itens.length) {
            cor('fill', [248, 250, 251]);
            cor('draw', PDF_COR.borda);
            doc.roundedRect(M, y, LARG, alturaMapa, 2, 2, 'FD');
            texto('Sem dados de processos neste período.', M + LARG / 2, y + alturaMapa / 2, 9, false, PDF_COR.suave, { align: 'center' });
        } else {
            squarify(itens, M, y, LARG, alturaMapa).forEach(function (r) {
                const it = r.item;
                const g = 0.5;
                const x = r.x + g;
                const yy = r.y + g;
                const w = r.w - g * 2;
                const h = r.h - g * 2;

                cor('fill', it.cor.rgb);
                doc.roundedRect(x, yy, w, h, 1.2, 1.2, 'F');

                const corTexto = it.cor.escuro ? [255, 255, 255] : PDF_COR.escuro;
                const detalhe = fmt(it.share, 1) + '% | ' +
                    (metrica === 'cpu' ? fmtMemoria(it.ram_mb) : fmt(it.shareCpu, 1) + '% CPU');

                if (w > 14 && h > 8) {
                    textoAjustado(it.nome, x + 2.5, yy + 5, 8, true, corTexto, w - 5);
                    textoAjustado(detalhe, x + 2.5, yy + 9.5, 6.5, false, corTexto, w - 5);
                }
            });
        }

        y += alturaMapa + 6;
    });

    // legenda da escala
    const legX = M + LARG - 62;
    texto('Menor consumo', legX - 2, y - 1.2, 6.5, false, PDF_COR.suave, { align: 'right' });
    const passos = 24;
    for (let i = 0; i < passos; i++) {
        cor('fill', corCalor(i / (passos - 1)).rgb);
        doc.rect(legX + (i * 28) / passos, y - 3.6, 28 / passos + 0.1, 2.8, 'F');
    }
    texto('Maior consumo', legX + 30, y - 1.2, 6.5, false, PDF_COR.suave);
    y += 6;

    /* ---------- Processos em destaque ---------- */
    secao('Processos em destaque', 54);

    const larguraTabela = (LARG - 6) / 2;

    ['cpu', 'ram'].forEach(function (metrica, idx) {
        const x0 = M + idx * (larguraTabela + 6);
        const itens = prepararItens(dados.processos, metrica).itens
            .filter(function (i) { return !i.outros && i.share > 0; })
            .slice(0, 5);

        cor('fill', PDF_COR.claro);
        doc.roundedRect(x0, y, larguraTabela, 7, 1.5, 1.5, 'F');
        texto(metrica === 'cpu' ? 'Por CPU' : 'Por RAM', x0 + 3, y + 4.8, 8, true, PDF_COR.escuro);
        texto('% do consumo', x0 + larguraTabela - 3, y + 4.8, 7, false, PDF_COR.suave, { align: 'right' });

        if (!itens.length) {
            texto('Sem dados no período.', x0 + 3, y + 14, 8, false, PDF_COR.suave);
            return;
        }

        itens.forEach(function (it, i) {
            const ly = y + 14 + i * 7;

            texto(String(i + 1), x0 + 3, ly, 8, true, PDF_COR.suave);
            textoAjustado(it.nome, x0 + 9, ly, 8.5, false, PDF_COR.texto, 36);

            const xBarra = x0 + 48;
            const larguraBarra = larguraTabela - 48 - 16;
            cor('fill', PDF_COR.borda);
            doc.roundedRect(xBarra, ly - 2.6, larguraBarra, 2.6, 1.3, 1.3, 'F');
            cor('fill', PDF_COR.azul);
            doc.roundedRect(xBarra, ly - 2.6, Math.max(larguraBarra * Math.min(it.share, 100) / 100, 1.5), 2.6, 1.3, 1.3, 'F');

            texto(fmt(it.share, 1) + '%', x0 + larguraTabela - 3, ly, 8.5, true, PDF_COR.texto, { align: 'right' });
        });
    });

    y += 14 + 5 * 7 + 4;

    /* ---------- Gráfico de uso ao longo do tempo ---------- */
    secao('Uso dos processos ao longo do tempo', 70);

    try {
        const canvas = graficos.linha.canvas;
        const imagem = graficos.linha.toBase64Image('image/png', 1);
        let larguraImg = LARG;
        let alturaImg = larguraImg * (canvas.height / canvas.width);

        if (alturaImg > 75) {
            alturaImg = 75;
            larguraImg = alturaImg * (canvas.width / canvas.height);
        }

        garantirEspaco(alturaImg + 4);
        doc.addImage(imagem, 'PNG', M, y, larguraImg, alturaImg);
        y += alturaImg + 4;
    } catch (erro) {
        texto('Gráfico indisponível.', M, y + 4, 9, false, PDF_COR.suave);
        y += 10;
    }

    texto('CPU e RAM: mediana das leituras de todas as máquinas monitoradas no período.', M, y + 2, 7, false, PDF_COR.suave);

    /* ---------- Rodapé em todas as páginas ---------- */
    const total = doc.getNumberOfPages();

    for (let i = 1; i <= total; i++) {
        doc.setPage(i);
        cor('draw', PDF_COR.borda);
        doc.setLineWidth(0.3);
        doc.line(M, PDF_PAGINA.altura - 11, M + LARG, PDF_PAGINA.altura - 11);
        texto('AquaShield - Visão Geral do Gestor', M, PDF_PAGINA.altura - 6.5, 7.5, false, PDF_COR.suave);
        texto('Página ' + i + ' de ' + total, M + LARG, PDF_PAGINA.altura - 6.5, 7.5, false, PDF_COR.suave, { align: 'right' });
    }

    return doc;
}

/* Texto que acompanha o PDF no Slack (formatação mrkdwn do Slack) */
function pdfMensagemSlack(dados) {
    const k = dados.kpis;
    const infra = dados.infra;
    const usuario = sessionStorage.NOME_USUARIO || 'Gestor';

    const linhas = [
        '*AquaShield • Visão Geral do Gestor*',
        'Período: ' + (PDF_ROTULO_PERIODO[dados.periodo] || dados.periodo),
        'CPU mediana: ' + (k.cpu_atual === null ? '--' : fmt(k.cpu_atual, 1) + '%') +
            ' • RAM mediana: ' + (k.ram_atual === null ? '--' : fmt(k.ram_atual, 1) + '%') +
            ' • Processos ativos: ' + fmt(k.processos_ativos, 0),
        'Disponibilidade: ' + fmt(infra.disponibilidade, 0) + '% (' + infra.maquinas_online + ' de ' +
            infra.maquinas_total + ' máquinas online) • Alertas ativos: ' + infra.alertas_ativos,
        'Enviado por ' + usuario
    ];

    return linhas.join('\n');
}

/* acao: 'baixar' (salva o arquivo) ou 'slack' (envia ao servidor, que posta no Slack via Python) */
async function gerarResumo(botao, acao) {
    if (!dadosAtuais) {
        exibirToast('Aguarde o carregamento dos dados para gerar o PDF.', 'alerta');
        return;
    }

    if (!window.jspdf || !window.jspdf.jsPDF) {
        exibirToast('Não foi possível carregar o gerador de PDF. Verifique a conexão e recarregue a página.', 'erro');
        return;
    }

    const dados = dadosAtuais;
    botao.disabled = true;
    botao.classList.add('gerando');

    try {
        const logo = await pdfCarregarLogo();
        const doc = pdfMontar(dados, logo);

        if (acao === 'slack') {
            const resposta = await fetch('/gestor/slack?mensagem=' + encodeURIComponent(pdfMensagemSlack(dados)), {
                method: 'POST',
                headers: { 'Content-Type': 'application/pdf' },
                body: doc.output('blob')
            });

            let corpo = null;
            try { corpo = await resposta.json(); } catch (e) { /* resposta sem JSON */ }

            if (!resposta.ok || !corpo || !corpo.ok) {
                throw new Error((corpo && corpo.erro) || 'O servidor não conseguiu enviar para o Slack.');
            }

            exibirToast('Resumo enviado para o Slack.', 'sucesso');
        } else {
            doc.save(pdfNomeArquivo());
            exibirToast('Resumo em PDF gerado com sucesso.', 'sucesso');
        }
    } catch (erro) {
        console.error('Erro ao gerar/enviar o resumo:', erro);
        exibirToast(acao === 'slack' ? 'Slack: ' + erro.message : 'Erro ao gerar o PDF.', 'erro');
    } finally {
        botao.disabled = false;
        botao.classList.remove('gerando');
    }
}

function baixarResumoPdf(botao) {
    return gerarResumo(botao, 'baixar');
}

function enviarResumoSlack(botao) {
    return gerarResumo(botao, 'slack');
}
