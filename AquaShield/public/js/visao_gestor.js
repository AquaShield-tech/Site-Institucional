/* Visão Geral do Gestor
   Consome as rotas /gestor/* (kpis, processos, serie, infra) e monta a tela. */

const COR_AZUL = '#0d84b2';
const COR_ESCURO = '#073442';
const COR_CIANO = '#46bdd8';
const COR_OK = '#16a34a';
const COR_ALERTA = '#f59e0b';
const COR_CRITICO = '#dc2626';

const INTERVALO_ATUALIZACAO_MS = 30000;
const INTERVALO_TEMPO_REAL_MS = 5000; // opção "Tempo real": atualiza de 5 em 5 segundos
const MAX_ITENS_MAPA = 5;

let periodoAtual = '24h';
let metricaMapa = 'cpu';
let metricaRanking = 'cpu';
let processosBrutos = [];
let requisicaoAtual = 0;
let carregando = false; // evita empilhar requisições quando a atualização é a cada 5 s
let dadosAtuais = null; // última carga completa (usada no PDF)
let temporizador = null;

const graficos = {};

/* ---------- Acesso: somente gestor ---------- */

(function protegerPagina() {
    if (sessionStorage.FK_CARGO && sessionStorage.FK_CARGO !== '1') {
        agendarToast('Acesso restrito ao gestor.', 'alerta');
        window.location.replace('inicio.html');
    }
})();

/* ---------- Utilidades ---------- */

function fmt(n, casas) {
    return Number(n).toLocaleString('pt-BR', {
        minimumFractionDigits: casas,
        maximumFractionDigits: casas
    });
}

function fmtMemoria(mb) {
    const v = Number(mb) || 0;
    if (v >= 1024) return fmt(v / 1024, 1) + ' GB';
    return fmt(v, 0) + ' MB';
}

function doisDigitos(n) {
    return String(n).padStart(2, '0');
}

function elemento(id) {
    return document.getElementById(id);
}

function buscarJson(rota) {
    return fetch(rota, { method: 'GET' }).then(function (resposta) {
        if (!resposta.ok) {
            // traz a mensagem do servidor (ex.: erro de SQL) para facilitar o diagnóstico
            return resposta.text().then(function (corpo) {
                throw new Error('HTTP ' + resposta.status + ' em ' + rota.split('?')[0] +
                    (corpo ? ' - ' + corpo : ''));
            });
        }
        return resposta.json();
    });
}

/* Ícone do processo (Bootstrap Icons) a partir do nome */
function iconeProcesso(nome) {
    const n = String(nome || '').toLowerCase();
    const mapa = [
        ['outros', 'bi-three-dots'],
        ['chrome', 'bi-browser-chrome'],
        ['edge', 'bi-browser-edge'],
        ['firefox', 'bi-browser-firefox'],
        ['safari', 'bi-browser-safari'],
        ['python', 'bi-filetype-py'],
        ['mysql', 'bi-database'],
        ['maria', 'bi-database'],
        ['postgres', 'bi-database'],
        ['mongo', 'bi-database'],
        ['redis', 'bi-database'],
        ['sql', 'bi-database'],
        ['docker', 'bi-box-seam'],
        ['container', 'bi-box-seam'],
        ['nginx', 'bi-hdd-network'],
        ['apache', 'bi-hdd-network'],
        ['httpd', 'bi-hdd-network'],
        ['java', 'bi-filetype-java'],
        ['node', 'bi-filetype-js'],
        ['slack', 'bi-slack'],
        ['teams', 'bi-microsoft-teams'],
        ['code', 'bi-code-square'],
        ['explorer', 'bi-windows'],
        ['system', 'bi-cpu'],
        ['ssh', 'bi-terminal'],
        ['bash', 'bi-terminal'],
        ['powershell', 'bi-terminal'],
        ['cmd', 'bi-terminal']
    ];

    for (let i = 0; i < mapa.length; i++) {
        if (n.indexOf(mapa[i][0]) !== -1) return mapa[i][1];
    }
    return 'bi-app-indicator';
}

/* ---------- Cabeçalho: atualização ---------- */

function modoTempoReal() {
    return periodoAtual === 'rt';
}

function marcarAtualizado(data, hora) {
    const caixa = elemento('gv_atualizado');
    caixa.classList.remove('erro');
    caixa.title = '';
    caixa.classList.toggle('ao-vivo', modoTempoReal());

    // segundos só aparecem no tempo real
    const horaTexto = modoTempoReal() ? hora : String(hora).slice(0, 5);
    elemento('gv_atualizado_txt').textContent = 'Atualizado em: ' + data + ' • ' + horaTexto;
}

function marcarErro(detalhe) {
    elemento('gv_atualizado').classList.remove('ao-vivo');
    elemento('gv_atualizado').classList.add('erro');
    elemento('gv_atualizado_txt').textContent = 'Falha ao atualizar os dados';
    // detalhe (quais blocos falharam e por quê) aparece ao passar o mouse
    elemento('gv_atualizado').title = detalhe || '';
}

/* ---------- KPIs ---------- */

function variacao(atual, anterior) {
    const a = Number(atual);
    const b = Number(anterior);
    if (!isFinite(a) || !isFinite(b) || b <= 0) return null;
    return ((a - b) / b) * 100;
}

function mostrarDelta(id, pct) {
    const el = elemento(id);

    if (pct === null) {
        el.className = 'gv-delta neutro';
        el.textContent = '';
        return;
    }

    const arredondado = Math.round(pct * 10) / 10;

    if (arredondado === 0) {
        el.className = 'gv-delta neutro';
        el.textContent = '0,0%';
        return;
    }

    // para consumo de recursos, subir é ruim e descer é bom
    const subiu = arredondado > 0;
    el.className = 'gv-delta ' + (subiu ? 'ruim' : 'bom');
    el.innerHTML = '<i class="bi ' + (subiu ? 'bi-arrow-up' : 'bi-arrow-down') + '"></i>' +
        fmt(Math.abs(arredondado), 1) + '%';
}

function preencherKpis(k) {
    elemento('kpi_cpu').textContent = k.cpu_atual === null ? '--' : fmt(k.cpu_atual, 1) + '%';
    elemento('kpi_ram').textContent = k.ram_atual === null ? '--' : fmt(k.ram_atual, 1) + '%';
    elemento('kpi_proc').textContent = fmt(k.processos_ativos, 0);
    elemento('kpi_maq').textContent = fmt(k.maquinas_monitoradas, 0);

    mostrarDelta('delta_cpu', variacao(k.cpu_atual, k.cpu_anterior));
    mostrarDelta('delta_ram', variacao(k.ram_atual, k.ram_anterior));
    mostrarDelta('delta_proc', variacao(k.processos_mediana_atual, k.processos_mediana_anterior));

    marcarAtualizado(k.atualizado_data, k.atualizado_hora);
}

function criarSparkline(idCanvas, cor) {
    return new Chart(elemento(idCanvas), {
        type: 'line',
        data: {
            labels: [],
            datasets: [{
                data: [],
                borderColor: cor,
                backgroundColor: cor + '22',
                fill: true,
                tension: 0.4,
                borderWidth: 1.8,
                pointRadius: 0,
                pointHoverRadius: 3,
                spanGaps: true
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false }, tooltip: { enabled: false } },
            scales: { x: { display: false }, y: { display: false, beginAtZero: true } },
            events: []
        }
    });
}

/* ---------- Série temporal ---------- */

function montarEixo(serie) {
    const n = serie.pontos;
    const b = serie.balde;
    const fim = Math.floor(serie.agora / b) * b;
    const baldes = [];

    for (let i = n - 1; i >= 0; i--) baldes.push(fim - i * b);

    const labels = baldes.map(function (s) {
        const d = new Date(s * 1000); // segundos "locais" do banco: usar getters UTC
        const hh = doisDigitos(d.getUTCHours());
        const mm = doisDigitos(d.getUTCMinutes());
        const ss = doisDigitos(d.getUTCSeconds());
        const dia = doisDigitos(d.getUTCDate()) + '/' + doisDigitos(d.getUTCMonth() + 1);

        if (b >= 86400) return dia;
        if (b >= 21600) return dia + ' ' + hh + 'h';
        if (b >= 3600) return hh + 'h';
        if (b < 60) return hh + ':' + mm + ':' + ss;
        return hh + ':' + mm;
    });

    return { baldes: baldes, labels: labels };
}

function serieParaVetor(baldes, registros, campo) {
    const mapa = {};
    registros.forEach(function (r) {
        const v = r[campo];
        mapa[Number(r.balde)] = (v === null || v === undefined) ? null : Number(v);
    });

    return baldes.map(function (b) {
        return mapa[b] === undefined ? null : mapa[b];
    });
}

function atualizarSparkline(chave, labels, dados) {
    const g = graficos[chave];
    g.data.labels = labels;
    g.data.datasets[0].data = dados;
    g.update('none');
}

function preencherSerie(serie) {
    const eixo = montarEixo(serie);
    const cpu = serieParaVetor(eixo.baldes, serie.uso, 'cpu');
    const ram = serieParaVetor(eixo.baldes, serie.uso, 'ram');
    const proc = serieParaVetor(eixo.baldes, serie.processos, 'processos');

    graficos.linha.data.labels = eixo.labels;
    graficos.linha.data.datasets[0].data = cpu;
    graficos.linha.data.datasets[1].data = ram;
    graficos.linha.options.scales.x.title.text =
        serie.balde >= 86400 ? 'Dia' : (serie.balde >= 21600 ? 'Dia e hora' : 'Hora');
    graficos.linha.update(modoTempoReal() ? 'none' : undefined); // sem animação a cada 5 s

    atualizarSparkline('sparkCpu', eixo.labels, cpu);
    atualizarSparkline('sparkRam', eixo.labels, ram);
    atualizarSparkline('sparkProc', eixo.labels, proc);
}

/* ---------- Mapa de calor (treemap) ---------- */

/* Agrupa: top N pela métrica + "Outros" (restante) e calcula a participação (%) */
function prepararItens(brutos, metrica) {
    const campo = metrica === 'cpu' ? 'cpu' : 'ram_mb';
    const campoPct = metrica === 'cpu' ? 'cpu' : 'ram_pct';

    const lista = brutos
        .map(function (p) {
            return {
                nome: p.nome,
                cpu: Number(p.cpu) || 0,
                ram_mb: Number(p.ram_mb) || 0,
                ram_pct: Number(p.ram_pct) || 0,
                instancias: Number(p.instancias) || 0,
                maquinas: Number(p.maquinas) || 0
            };
        })
        .filter(function (p) {
            return p.nome !== 'Outros' && (p.cpu > 0 || p.ram_mb > 0);
        });

    // "Outros" gravado pelo script de captura entra no restante
    const outrosBanco = brutos.filter(function (p) { return p.nome === 'Outros'; });

    const totalCpu = lista.reduce(function (a, p) { return a + p.cpu; }, 0) +
        outrosBanco.reduce(function (a, p) { return a + Number(p.cpu || 0); }, 0);
    const totalRam = lista.reduce(function (a, p) { return a + p.ram_mb; }, 0) +
        outrosBanco.reduce(function (a, p) { return a + Number(p.ram_mb || 0); }, 0);

    lista.sort(function (a, b) { return b[campo] - a[campo]; });

    const topo = lista.slice(0, MAX_ITENS_MAPA);
    const resto = lista.slice(MAX_ITENS_MAPA);

    const itens = topo.map(function (p) {
        return {
            nome: p.nome,
            cpu: p.cpu,
            ram_mb: p.ram_mb,
            instancias: p.instancias,
            maquinas: p.maquinas,
            shareCpu: totalCpu > 0 ? (p.cpu / totalCpu) * 100 : 0,
            shareRam: totalRam > 0 ? (p.ram_mb / totalRam) * 100 : 0,
            outros: false
        };
    });

    let outCpu = outrosBanco.reduce(function (a, p) { return a + Number(p.cpu || 0); }, 0);
    let outRam = outrosBanco.reduce(function (a, p) { return a + Number(p.ram_mb || 0); }, 0);
    let outInst = outrosBanco.reduce(function (a, p) { return a + Number(p.instancias || 0); }, 0);

    resto.forEach(function (p) {
        outCpu += p.cpu;
        outRam += p.ram_mb;
        outInst += p.instancias;
    });

    if (outCpu > 0 || outRam > 0) {
        itens.push({
            nome: 'Outros',
            cpu: outCpu,
            ram_mb: outRam,
            instancias: outInst,
            maquinas: 0,
            shareCpu: totalCpu > 0 ? (outCpu / totalCpu) * 100 : 0,
            shareRam: totalRam > 0 ? (outRam / totalRam) * 100 : 0,
            outros: true
        });
    }

    itens.forEach(function (it) {
        it.share = metrica === 'cpu' ? it.shareCpu : it.shareRam;
    });

    return { itens: itens, campoPct: campoPct };
}

/* Escala de calor com as cores do site: claro -> ciano -> azul -> azul-escuro */
function corCalor(t) {
    const paradas = [
        [0.0, [212, 237, 244]],  // #d4edf4
        [0.4, [70, 189, 216]],   // #46bdd8
        [0.72, [13, 132, 178]],  // #0d84b2
        [1.0, [7, 52, 66]]       // #073442
    ];

    const x = Math.max(0, Math.min(1, t));

    for (let i = 1; i < paradas.length; i++) {
        if (x <= paradas[i][0]) {
            const a = paradas[i - 1];
            const b = paradas[i];
            const f = (x - a[0]) / (b[0] - a[0]);
            const c = a[1].map(function (v, k) { return Math.round(v + (b[1][k] - v) * f); });
            return { css: 'rgb(' + c.join(',') + ')', rgb: c, escuro: x >= 0.38 };
        }
    }
    return { css: 'rgb(7,52,66)', rgb: [7, 52, 66], escuro: true };
}

/* Treemap "squarified" */
function squarify(itens, x, y, w, h) {
    const total = itens.reduce(function (a, i) { return a + i.peso; }, 0);
    const area = w * h;
    const nos = itens.map(function (i) {
        return { item: i, area: (i.peso / total) * area };
    });
    const saida = [];

    function pior(linha, lado) {
        const soma = linha.reduce(function (a, n) { return a + n.area; }, 0);
        const max = Math.max.apply(null, linha.map(function (n) { return n.area; }));
        const min = Math.min.apply(null, linha.map(function (n) { return n.area; }));
        return Math.max((lado * lado * max) / (soma * soma), (soma * soma) / (lado * lado * min));
    }

    let restante = nos.slice();

    while (restante.length) {
        const lado = Math.min(w, h);
        let linha = [restante[0]];
        let i = 1;

        while (i < restante.length && pior(linha.concat([restante[i]]), lado) <= pior(linha, lado)) {
            linha.push(restante[i]);
            i++;
        }

        const areaLinha = linha.reduce(function (a, n) { return a + n.area; }, 0);

        if (w >= h) {
            const largura = areaLinha / h;
            let cy = y;
            linha.forEach(function (n) {
                const altura = n.area / largura;
                saida.push({ item: n.item, x: x, y: cy, w: largura, h: altura });
                cy += altura;
            });
            x += largura;
            w -= largura;
        } else {
            const altura = areaLinha / w;
            let cx = x;
            linha.forEach(function (n) {
                const largura = n.area / altura;
                saida.push({ item: n.item, x: cx, y: y, w: largura, h: altura });
                cx += largura;
            });
            y += altura;
            h -= altura;
        }

        restante = restante.slice(linha.length);
    }

    return saida;
}

function textoSecundario(it, metrica) {
    if (metrica === 'cpu') return fmtMemoria(it.ram_mb);
    return fmt(it.shareCpu, 1) + '% CPU';
}

/* Itens do mapa já com peso (área), cor e ordem, reaproveitados no PDF */
function montarItensMapa(metrica) {
    const preparado = prepararItens(processosBrutos, metrica);
    const itens = preparado.itens.filter(function (i) { return i.share > 0; });

    if (!itens.length) return { itens: [], maximo: 1 };

    const maximo = Math.max.apply(null, itens
        .filter(function (i) { return !i.outros; })
        .map(function (i) { return i.share; })
        .concat([0.0001]));

    // peso mínimo evita blocos minúsculos ilegíveis
    const somaShare = itens.reduce(function (a, i) { return a + i.share; }, 0);

    itens.forEach(function (i) {
        i.peso = Math.max(i.share, somaShare * 0.06);
        i.cor = i.outros ? { css: '#e3eaee', rgb: [227, 234, 238], escuro: false } : corCalor(i.share / maximo);
    });

    itens.sort(function (a, b) { return b.peso - a.peso; });

    return { itens: itens, maximo: maximo };
}

function desenharMapa() {
    const caixa = elemento('gv_mapa');
    caixa.innerHTML = '';

    const itens = montarItensMapa(metricaMapa).itens;

    if (!itens.length) {
        caixa.innerHTML = '<div class="gv-vazio"><i class="bi bi-grid-3x3-gap"></i>' +
            '<strong>Sem dados de processos neste período</strong>' +
            '<span>Verifique se o script de captura está em execução nas máquinas.</span></div>';
        return;
    }

    const larg = caixa.clientWidth;
    const alt = caixa.clientHeight;
    if (!larg || !alt) return;

    const retangulos = squarify(itens, 0, 0, larg, alt);
    const GAP = 2;

    retangulos.forEach(function (r) {
        const it = r.item;
        const cor = it.cor;
        const tile = document.createElement('div');
        tile.className = 'gv-tile';

        tile.classList.add(cor.escuro ? 'escuro' : 'claro');
        tile.style.backgroundColor = cor.css;
        tile.style.left = (r.x + GAP) + 'px';
        tile.style.top = (r.y + GAP) + 'px';
        tile.style.width = Math.max(r.w - GAP * 2, 0) + 'px';
        tile.style.height = Math.max(r.h - GAP * 2, 0) + 'px';

        if (r.w < 150 || r.h < 74) tile.classList.add('compacto');

        const detalhe = it.outros
            ? 'Demais processos'
            : it.instancias.toFixed(0) + ' instância(s) em ' + it.maquinas + ' máquina(s)';
        tile.title = it.nome + '\nCPU: ' + fmt(it.shareCpu, 1) + '% do consumo dos processos\nRAM: ' +
            fmtMemoria(it.ram_mb) + ' (' + fmt(it.shareRam, 1) + '%)\n' + detalhe;

        const icone = document.createElement('div');
        icone.className = 'gv-tile-icone';
        icone.innerHTML = '<i class="bi ' + iconeProcesso(it.nome) + '"></i>';

        const texto = document.createElement('div');
        texto.className = 'gv-tile-texto';

        const nome = document.createElement('div');
        nome.className = 'gv-tile-nome';
        nome.textContent = it.nome;

        const valor = document.createElement('div');
        valor.className = 'gv-tile-valor';
        valor.textContent = fmt(it.share, 1) + '% | ' + textoSecundario(it, metricaMapa);

        texto.appendChild(nome);
        texto.appendChild(valor);
        tile.appendChild(icone);
        tile.appendChild(texto);
        caixa.appendChild(tile);
    });
}

/* ---------- Ranking ---------- */

function desenharRanking() {
    const lista = elemento('gv_ranking');
    lista.innerHTML = '';

    const preparado = prepararItens(processosBrutos, metricaRanking);
    const itens = preparado.itens
        .filter(function (i) { return !i.outros && i.share > 0; })
        .slice(0, 5);

    if (!itens.length) {
        const vazio = document.createElement('li');
        vazio.className = 'gv-vazio-lista';
        vazio.textContent = 'Sem dados de processos neste período.';
        lista.appendChild(vazio);
        return;
    }

    itens.forEach(function (it, idx) {
        const li = document.createElement('li');
        li.innerHTML =
            '<span class="gv-rank-pos">' + (idx + 1) + '</span>' +
            '<span class="gv-rank-icone"><i class="bi ' + iconeProcesso(it.nome) + '"></i></span>' +
            '<span class="gv-rank-nome"></span>' +
            '<span class="gv-rank-barra"><i></i></span>' +
            '<span class="gv-rank-valor">' + fmt(it.share, 1) + '%</span>';
        li.querySelector('.gv-rank-nome').textContent = it.nome;
        li.querySelector('.gv-rank-barra i').style.width = Math.min(100, it.share) + '%';
        lista.appendChild(li);
    });
}

/* ---------- Disponibilidade (card Máquinas Monitoradas) ---------- */

function preencherDisponibilidade(infra) {
    const total = infra.maquinas_total;
    const online = infra.maquinas_online;
    const disp = Math.max(0, Math.min(100, Number(infra.disponibilidade) || 0));

    elemento('gv_disp').textContent = total === 0 ? '--' : fmt(disp, 0) + '%';
    elemento('gv_disp_sub').textContent = total === 0
        ? 'Nenhuma máquina cadastrada'
        : online + ' de ' + total + ' máquina' + (total === 1 ? '' : 's') + ' online';

    // 100% = verde, a partir de 50% = amarelo, abaixo disso = vermelho
    const corDisp = disp >= 100 ? COR_OK : (disp >= 50 ? COR_ALERTA : COR_CRITICO);
    graficos.donut.data.datasets[0].data = total === 0 ? [0, 100] : [disp, 100 - disp];
    graficos.donut.data.datasets[0].backgroundColor = [corDisp, '#e0e7eb'];
    graficos.donut.update(modoTempoReal() ? 'none' : undefined);
}

/* ---------- Últimos alertas ---------- */

function iconeComponente(nome) {
    const n = String(nome || '').toLowerCase();
    if (n.indexOf('cpu') !== -1) return 'bi-cpu';
    if (n.indexOf('ram') !== -1) return 'bi-memory';
    if (n.indexOf('disco') !== -1) return 'bi-hdd';
    return 'bi-exclamation-triangle';
}

function preencherAlertas(alertas) {
    const lista = elemento('gv_alertas_lista');
    lista.innerHTML = '';

    if (!alertas.length) {
        lista.innerHTML = '<li class="gv-sem-alertas"><i class="bi bi-check-circle"></i>' +
            '<strong>Nenhum alerta no período</strong>' +
            '<span>Todas as máquinas dentro dos limites configurados.</span></li>';
        return;
    }

    const periodoLongo = periodoAtual === '7d' || periodoAtual === '30d';

    alertas.slice(0, 4).forEach(function (a) {
        const critico = a.nivel === 'Crítico';
        const comp = String(a.componente || '');
        const ocorrencias = Number(a.ocorrencias) || 1;

        const li = document.createElement('li');
        li.className = 'gv-alerta' + (critico ? ' critico' : '');
        li.innerHTML =
            '<span class="gv-alerta-icone"><i class="bi ' + iconeComponente(comp) + '"></i></span>' +
            '<div>' +
                '<div class="gv-alerta-topo"><strong></strong><span class="gv-comp"></span></div>' +
                '<span class="gv-alerta-desc"></span>' +
            '</div>' +
            '<div class="gv-alerta-lado">' +
                '<span class="tag ' + (critico ? 'tag-critico' : 'tag-alerta') + '"></span>' +
                '<small></small>' +
            '</div>';

        li.querySelector('strong').textContent = a.maquina;

        const tagComp = li.querySelector('.gv-comp');
        tagComp.textContent = comp.toUpperCase();
        if (comp.toLowerCase() === 'ram') tagComp.classList.add('ram');

        li.querySelector('.gv-alerta-desc').textContent =
            'Uso ' + fmt(a.valor, 1) + '% • limite ' + fmt(a.limite, 0) + '% • ' + ocorrencias + 'x';

        li.querySelector('.tag').textContent = a.nivel;
        li.querySelector('small').textContent = periodoLongo ? a.data_hora : a.hora;

        lista.appendChild(li);
    });
}

/* ---------- Carregamento ---------- */

function carregarTudo(mostrarGiro) {
    const idEmpresa = sessionStorage.FK_EMPRESA;

    if (!idEmpresa || idEmpresa === 'undefined' || idEmpresa === 'null') {
        marcarErro('FK_EMPRESA ausente na sessão. Faça login novamente.');
        exibirToast('Empresa não encontrada na sessão. Faça login novamente.', 'erro');
        return;
    }

    const token = ++requisicaoAtual;
    carregando = true;
    const botao = elemento('gv_btn_atualizar');
    if (mostrarGiro) botao.classList.add('girando');

    const base = '/gestor/';
    const q = '/' + idEmpresa + '?periodo=' + periodoAtual;

    // cada bloco carrega de forma independente: se um falhar, os demais continuam aparecendo
    const blocos = [
        { nome: 'KPIs', rota: 'kpis' },
        { nome: 'processos', rota: 'processos' },
        { nome: 'série temporal', rota: 'serie' },
        { nome: 'infraestrutura', rota: 'infra' },
        { nome: 'alertas', rota: 'alertas' }
    ];

    Promise.allSettled(blocos.map(function (b) { return buscarJson(base + b.rota + q); }))
        .then(function (resultados) {
            if (token !== requisicaoAtual) return; // resposta antiga (troca de período)

            const falhas = [];
            const d = resultados.map(function (res, i) {
                if (res.status === 'fulfilled') return res.value;
                const msg = String(res.reason && res.reason.message ? res.reason.message : res.reason);
                console.error('Erro ao carregar ' + blocos[i].nome + ':', msg);
                falhas.push(blocos[i].nome + ' (' + msg + ')');
                return null;
            });

            function seguro(nome, fn) {
                try {
                    fn();
                } catch (erro) {
                    console.error('Erro ao montar ' + nome + ':', erro);
                    falhas.push(nome + ' (' + erro.message + ')');
                }
            }

            if (d[0]) seguro('KPIs', function () { preencherKpis(d[0]); });
            if (d[1]) {
                processosBrutos = d[1];
                seguro('mapa de calor', desenharMapa);
                seguro('processos em destaque', desenharRanking);
            }
            if (d[2]) seguro('série temporal', function () { preencherSerie(d[2]); });
            if (d[3]) seguro('infraestrutura', function () { preencherDisponibilidade(d[3]); });
            if (d[4]) seguro('alertas', function () { preencherAlertas(d[4]); });

            // o PDF só usa a carga completa
            if (d.every(function (x) { return x !== null; })) {
                dadosAtuais = { periodo: periodoAtual, kpis: d[0], processos: d[1], serie: d[2], infra: d[3], alertas: d[4] };
            }

            if (falhas.length) {
                marcarErro(falhas.join('\n'));
                if (mostrarGiro) exibirToast('Alguns dados não puderam ser carregados. Veja o console (F12) para detalhes.', 'erro');
            }
        })
        .finally(function () {
            if (token === requisicaoAtual) {
                botao.classList.remove('girando');
                carregando = false;
            }
        });
}

function agendarAtualizacao() {
    clearInterval(temporizador);

    const intervalo = modoTempoReal() ? INTERVALO_TEMPO_REAL_MS : INTERVALO_ATUALIZACAO_MS;

    temporizador = setInterval(function () {
        if (!document.hidden && !carregando) carregarTudo(false);
    }, intervalo);
}

/* ---------- Inicialização ---------- */

function criarGraficos() {
    graficos.sparkCpu = criarSparkline('spark_cpu', COR_AZUL);
    graficos.sparkRam = criarSparkline('spark_ram', COR_ESCURO);
    graficos.sparkProc = criarSparkline('spark_proc', COR_CIANO);

    graficos.linha = new Chart(elemento('gv_grafico_linha'), {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'CPU',
                    data: [],
                    borderColor: COR_AZUL,
                    backgroundColor: 'rgba(13, 132, 178, 0.10)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2.5,
                    pointRadius: 2.5,
                    pointHoverRadius: 5,
                    spanGaps: true
                },
                {
                    label: 'RAM',
                    data: [],
                    borderColor: COR_ESCURO,
                    backgroundColor: 'rgba(7, 52, 66, 0.06)',
                    fill: true,
                    tension: 0.4,
                    borderWidth: 2.5,
                    pointRadius: 2.5,
                    pointHoverRadius: 5,
                    spanGaps: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    position: 'top',
                    align: 'end',
                    labels: {
                        usePointStyle: true,
                        boxWidth: 8,
                        font: { family: 'Inter', size: 12 },
                        generateLabels: function (chart) {
                            return chart.data.datasets.map(function (ds, i) {
                                return {
                                    text: ds.label,
                                    fillStyle: ds.borderColor,
                                    strokeStyle: ds.borderColor,
                                    lineWidth: 0,
                                    pointStyle: 'circle',
                                    hidden: !chart.isDatasetVisible(i),
                                    datasetIndex: i
                                };
                            });
                        }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function (c) {
                            return c.parsed.y === null ? c.dataset.label + ': sem dados' :
                                c.dataset.label + ': ' + fmt(c.parsed.y, 1) + '%';
                        }
                    }
                }
            },
            scales: {
                y: {
                    min: 0,
                    max: 100,
                    grid: { color: '#eef2f4' },
                    ticks: { stepSize: 25, callback: function (v) { return v + '%'; }, font: { family: 'Inter', size: 11 } }
                },
                x: {
                    title: { display: true, text: 'Hora', font: { family: 'Inter', size: 12 } },
                    grid: { display: false },
                    ticks: { font: { family: 'Inter', size: 11 }, maxRotation: 0, autoSkipPadding: 14 }
                }
            }
        }
    });

    graficos.donut = new Chart(elemento('gv_donut'), {
        type: 'doughnut',
        data: {
            labels: ['Disponível', 'Indisponível'],
            datasets: [{ data: [0, 100], backgroundColor: [COR_OK, '#e0e7eb'], borderWidth: 0 }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '72%',
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: function (c) { return c.label + ': ' + fmt(c.parsed, 1) + '%'; }
                    }
                }
            }
        }
    });
}

function ativarAbas(seletor, aoTrocar) {
    const botoes = document.querySelectorAll(seletor + ' [data-metrica]');
    botoes.forEach(function (botao) {
        botao.addEventListener('click', function () {
            botoes.forEach(function (b) { b.classList.remove('ativo'); });
            botao.classList.add('ativo');
            aoTrocar(botao.dataset.metrica);
        });
    });
}

function iniciar() {
    if (sessionStorage.FK_CARGO && sessionStorage.FK_CARGO !== '1') return;

    criarGraficos();

    elemento('gv_periodo').addEventListener('change', function (e) {
        periodoAtual = e.target.value;
        carregarTudo(true);
        agendarAtualizacao();
    });

    elemento('gv_btn_pdf').addEventListener('click', function () {
        baixarResumoPdf(elemento('gv_btn_pdf'));
    });

    elemento('gv_btn_slack').addEventListener('click', function () {
        enviarResumoSlack(elemento('gv_btn_slack'));
    });

    elemento('gv_btn_atualizar').addEventListener('click', function () {
        carregarTudo(true);
        agendarAtualizacao();
    });

    ativarAbas('#gv_abas_mapa', function (m) {
        metricaMapa = m;
        desenharMapa();
    });

    ativarAbas('#gv_abas_ranking', function (m) {
        metricaRanking = m;
        desenharRanking();
    });

    // refaz o treemap quando o tamanho da caixa muda
    let tamanhoAnterior = '';
    new ResizeObserver(function () {
        const caixa = elemento('gv_mapa');
        const tamanho = caixa.clientWidth + 'x' + caixa.clientHeight;
        if (tamanho !== tamanhoAnterior) {
            tamanhoAnterior = tamanho;
            if (processosBrutos.length) desenharMapa();
        }
    }).observe(elemento('gv_mapa'));

    carregarTudo(false);
    agendarAtualizacao();
}

// scripts "defer" executam antes do DOMContentLoaded; o Chart.js também é defer e vem antes
document.addEventListener('DOMContentLoaded', iniciar);
