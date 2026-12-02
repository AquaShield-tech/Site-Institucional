
document.addEventListener("DOMContentLoaded", async () => {

    // ==========================================
    // 1. CONFIGURAÇÕES
    // ==========================================

    const INTERVALO = 5000;
    const LIMITE_DESATUALIZACAO = 90000;

    const COR_CRITICO = "#dc2626";
    const COR_ALERTA = "#f59e0b";

    const MENSAGEM_VAZIA =
        "Nenhuma nova ocorrência de alerta ou crítico nas últimas 24 horas.";


    // ==========================================
    // 2. CRIAR MENSAGEM CENTRALIZADA
    // ==========================================

    function criarMensagem(canvas) {

        const container = canvas.parentElement;

        container.style.position = "relative";

        const mensagem = document.createElement("div");

        mensagem.id = canvas.id + "EmptyState";

        Object.assign(mensagem.style, {

            position: "absolute",

            inset: "0",

            display: "none",

            alignItems: "center",

            justifyContent: "center",

            textAlign: "center",

            padding: "30px",

            boxSizing: "border-box",

            fontFamily: "Inter, sans-serif",

            fontSize: "16px",

            lineHeight: "1.6",

            color: "#6f8392",

            zIndex: "2"

        });

        mensagem.setAttribute("role", "status");

        container.appendChild(mensagem);

        return mensagem;
    }


    // ==========================================
    // 3. CRIAR INDICADOR DE AVALIAÇÃO PARCIAL
    // ==========================================

    function criarIndicadorParcial(canvas) {

        const card = canvas.closest(".warnings-card");

        if (!card) return null;

        const indicador = document.createElement("div");

        Object.assign(indicador.style, {

            display: "none",

            fontSize: "10px",

            color: "#a86c0b",

            lineHeight: "1.4",

            marginTop: "8px",

            flexShrink: "0"

        });

        indicador.setAttribute("role", "status");

        card.appendChild(indicador);

        return indicador;
    }


    function atualizarIndicadorParcial(grafico, parcial) {

        if (!grafico?.indicadorParcial) return;

        grafico.indicadorParcial.textContent = parcial

            ? "Avaliação parcial: existem capturas indisponíveis ou desatualizadas."

            : "";

        grafico.indicadorParcial.style.display = parcial

            ? "block"

            : "none";
    }


    // ==========================================
    // 4. CRIAR GRÁFICO DE AVISOS
    // ==========================================

    function criarGraficoAvisos(idCanvas) {

        const canvas = document.getElementById(idCanvas);

        if (!canvas) {

            return null;
        }

        const grafico = new Chart(canvas, {

            type: "doughnut",

            data: {

                labels: ["Crítico", "Alerta"],

                datasets: [{

                    data: [0, 0],

                    backgroundColor: [

                        COR_CRITICO,
                        COR_ALERTA

                    ],

                    borderColor: "#ffffff",

                    borderWidth: 2

                }]
            },

            options: {

                responsive: true,

                maintainAspectRatio: false,

                animation: false,

                cutout: "68%",

                plugins: {

                    legend: {

                        position: "bottom",

                        onClick: function () {},

                        labels: {

                            usePointStyle: true,

                            boxWidth: 8,

                            font: {

                                family: "Inter",

                                size: 12
                            },

                            generateLabels: function (chart) {

                                const dataset =
                                    chart.data.datasets[0];

                                return chart.data.labels.map(

                                    (label, index) => ({

                                        text:
                                            `${label}: ${dataset.data[index]}`,

                                        fillStyle:
                                            dataset.backgroundColor[index],

                                        strokeStyle:
                                            dataset.backgroundColor[index],

                                        pointStyle: "circle",

                                        lineWidth: 0,

                                        hidden: false,

                                        index: index

                                    })
                                );
                            }
                        }
                    }
                }
            }
        });

        grafico.mensagemAvisos =
            criarMensagem(canvas);

        grafico.indicadorParcial =
            criarIndicadorParcial(canvas);

        return grafico;
    }


    // ==========================================
    // 5. ESCONDER GRÁFICO E MOSTRAR MENSAGEM
    // ==========================================

    function mostrarMensagem(grafico, texto) {

        if (!grafico) return;

        grafico.canvas.style.setProperty(

            "visibility",

            "hidden",

            "important"
        );

        grafico.canvas.setAttribute(

            "aria-hidden",

            "true"
        );

        grafico.mensagemAvisos.textContent = texto;

        grafico.mensagemAvisos.style.display = "flex";

        atualizarIndicadorParcial(grafico, false);
    }


    // ==========================================
    // 6. MOSTRAR GRÁFICO
    // ==========================================

    function mostrarGrafico(grafico) {

        if (!grafico) return;

        grafico.mensagemAvisos.style.display = "none";

        grafico.canvas.style.removeProperty(

            "visibility"
        );

        grafico.canvas.removeAttribute(

            "aria-hidden"
        );
    }


    // ==========================================
    // 7. VERIFICAR HORÁRIO DA CAPTURA
    // ==========================================

    function capturaAtualizada(dataHora) {

        if (!dataHora) {

            return false;
        }

        const momentoCaptura = Date.parse(dataHora);

        if (!Number.isFinite(momentoCaptura)) {

            return false;
        }

        const diferenca = Date.now() - momentoCaptura;

        return diferenca >= -30000 &&
               diferenca <= LIMITE_DESATUALIZACAO;
    }


    // ==========================================
    // 8. ATUALIZAR QUANTIDADE DE AVISOS
    // ==========================================

    function atualizarGraficoAvisos(grafico, dados) {

        if (!grafico) return;

        const criticos = Number(dados.criticos);

        const alertas = Number(dados.alertas);

        if (

            dados.criticos == null ||

            dados.alertas == null ||

            !Number.isSafeInteger(criticos) ||

            !Number.isSafeInteger(alertas) ||

            criticos < 0 ||

            alertas < 0

        ) {

            throw new Error(

                "Valores de avisos inválidos."
            );
        }


        const parcial = dados.parcial === true;


        // ==========================================
        // NÃO EXISTEM AVISOS
        // ==========================================

        if (criticos === 0 && alertas === 0) {

            if (parcial) {

                mostrarMensagem(

                    grafico,

                    "Avaliação parcial: não há informações suficientes para confirmar a ausência de avisos."
                );

            } else {

                mostrarMensagem(

                    grafico,

                    MENSAGEM_VAZIA
                );
            }

            return;
        }


        // ==========================================
        // EXISTEM AVISOS
        // ==========================================

        grafico.data.datasets[0].data = [

            criticos,

            alertas
        ];

        mostrarGrafico(grafico);

        atualizarIndicadorParcial(

            grafico,

            parcial
        );

        grafico.update("none");
    }


    // ==========================================
    // 9. INICIALIZAR OS GRÁFICOS
    // ==========================================

    const graficoOcupacao = criarGraficoAvisos(

        "occupancyWarningsChart"
    );

    const graficoSaude = criarGraficoAvisos(

        "healthWarningsChart"
    );

    mostrarMensagem(

        graficoOcupacao,

        "Consultando máquinas..."
    );

    mostrarMensagem(

        graficoSaude,

        "Consultando máquinas..."
    );


    // ==========================================
    // 10. IDENTIFICAR EMPRESA E MÁQUINA
    // ==========================================

    if (!window.contextoDisco) {

        mostrarMensagem(

            graficoOcupacao,

            "Aguardando integração do seletor."
        );

        mostrarMensagem(

            graficoSaude,

            "Aguardando integração do seletor."
        );

        return;
    }

    const contexto = await window.contextoDisco;

    if (!contexto) {

        mostrarMensagem(

            graficoOcupacao,

            "Selecione uma máquina para consultar os avisos."
        );

        mostrarMensagem(

            graficoSaude,

            "Selecione uma máquina para consultar os avisos."
        );

        return;
    }

    const { idEmpresa, idMaquina } = contexto;


    // ==========================================
    // 11. BUSCAR AVISOS
    // ==========================================

    async function buscarAvisos(grafico, tipo) {

        if (!grafico) return;

        const prefixo = tipo === "saude"

            ? "/disco/saude"

            : "/disco";

        try {

            // CONSULTAR KPIs

            const respostaKpis = await fetch(

                `${prefixo}/kpis/${idEmpresa}/${idMaquina}`,

                { cache: "no-store" }
            );


            // MÁQUINA SEM CAPTURAS

            if (

                respostaKpis.status === 404 ||

                respostaKpis.status === 204

            ) {

                mostrarMensagem(

                    grafico,

                    "Nenhuma captura encontrada para esta máquina."
                );

                return;
            }


            // ERRO NA CONSULTA

            if (!respostaKpis.ok) {

                throw new Error(

                    "Erro ao consultar KPIs."
                );
            }

            const dadosKpis =
                await respostaKpis.json();

            const idComponente =
                Number(dadosKpis.id_componente);

            if (

                !Number.isSafeInteger(idComponente) ||

                idComponente <= 0

            ) {

                throw new Error(

                    "Componente de disco inválido."
                );
            }


            // VERIFICAR SE A CAPTURA ESTÁ ATUALIZADA

            const desatualizada =

                !capturaAtualizada(dadosKpis.data_hora);


            // CONSULTAR AVISOS

            const respostaAvisos = await fetch(

                `${prefixo}/avisos/${idEmpresa}/${idMaquina}/${idComponente}`,

                { cache: "no-store" }
            );

            if (!respostaAvisos.ok) {

                throw new Error(

                    "Erro ao consultar avisos."
                );
            }

            const dados =
                await respostaAvisos.json();


            // IDENTIFICAR AVALIAÇÃO PARCIAL

            const dadosAvisos = {

                ...dados,

                parcial:

                    dados.parcial === true ||

                    desatualizada
            };


            // ATUALIZAR GRÁFICO

            atualizarGraficoAvisos(

                grafico,

                dadosAvisos
            );

        } catch (erro) {

            console.error(

                `Erro nos avisos de ${tipo}:`,

                erro
            );

            mostrarMensagem(

                grafico,

                "Não foi possível consultar os avisos desta máquina."
            );

        } finally {

            setTimeout(

                () => buscarAvisos(grafico, tipo),

                INTERVALO
            );
        }
    }


    // ==========================================
    // 12. INICIAR MONITORAMENTO
    // ==========================================

    if (graficoOcupacao) {

        mostrarMensagem(

            graficoOcupacao,

            "Consultando avisos..."
        );

        buscarAvisos(

            graficoOcupacao,

            "ocupacao"
        );
    }

    if (graficoSaude) {

        mostrarMensagem(

            graficoSaude,

            "Consultando avisos..."
        );

        buscarAvisos(

            graficoSaude,

            "saude"
        );
    }

    console.log(

        "AquaShield: monitoramento de avisos iniciado!"
    );

});
