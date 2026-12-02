// ==========================================
// CONTEXTO DA DASHBOARD DE DISCO
// ==========================================

window.contextoDisco = new Promise((resolve) => {

    document.addEventListener("DOMContentLoaded", async () => {

        const idEmpresa = Number(
            sessionStorage.getItem("FK_EMPRESA")
        );

        const seletor = document.getElementById(
            "seletorMaquina"
        );

        const mensagem = document.getElementById(
            "mensagemMaquina"
        );


        // ==========================================
        // VALIDAR EMPRESA
        // ==========================================

        if (!Number.isSafeInteger(idEmpresa) ||
            idEmpresa <= 0) {

            window.location.replace("login.html");

            resolve(null);

            return;
        }

        if (!seletor) {

            console.error(
                "Seletor de máquinas não encontrado."
            );

            resolve(null);

            return;
        }


        // ==========================================
        // ATUALIZAR NAVEGAÇÃO
        // ==========================================

        function atualizarNavegacao(idMaquina) {

            const links = document.querySelectorAll(
                ".view-tabs a"
            );

            links.forEach(link => {

                const url = new URL(
                    link.href,
                    window.location.href
                );

                url.searchParams.set(
                    "idMaquina",
                    idMaquina
                );

                link.href = url.href;
            });
        }


        // ==========================================
        // BUSCAR MÁQUINAS DA EMPRESA
        // ==========================================

        try {

            seletor.disabled = true;

            seletor.replaceChildren(
                new Option("Carregando máquinas...", "")
            );

            const resposta = await fetch(

                `/maquina/listar/${idEmpresa}`,

                { cache: "no-store" }

            );

            if (!resposta.ok) {

                throw new Error(
                    "Erro ao consultar máquinas."
                );
            }

            const resultado = await resposta.json();

            if (!Array.isArray(resultado)) {

                throw new Error(
                    "Lista de máquinas inválida."
                );
            }

            const maquinas = resultado.filter(maquina =>

                Number.isSafeInteger(Number(maquina.id)) &&
                Number(maquina.id) > 0

            );


            // ==========================================
            // NENHUMA MÁQUINA CADASTRADA
            // ==========================================

            if (maquinas.length === 0) {

                seletor.replaceChildren(
                    new Option("Nenhuma máquina cadastrada", "")
                );

                if (mensagem) {

                    mensagem.textContent =
                        "Nenhuma máquina disponível para monitoramento.";
                }

                resolve(null);

                return;
            }


            // ==========================================
            // PREENCHER SELETOR
            // ==========================================

            seletor.replaceChildren(
                new Option("Selecione uma máquina", "")
            );

            maquinas.forEach(maquina => {

                seletor.add(

                    new Option(
                        maquina.hostname || `Máquina ${maquina.id}`,
                        maquina.id
                    )

                );
            });

            seletor.disabled = false;


            // ==========================================
            // IDENTIFICAR MÁQUINA SELECIONADA
            // ==========================================

            const url = new URL(window.location.href);

            let idMaquina = Number(
                url.searchParams.get("idMaquina")
            );

            const maquinaValida = maquinas.some(
                maquina => Number(maquina.id) === idMaquina
            );

            if (!maquinaValida) {

                idMaquina = maquinas.length === 1
                    ? Number(maquinas[0].id)
                    : null;
            }


            // ==========================================
            // TROCAR MÁQUINA
            // ==========================================

            seletor.addEventListener("change", () => {

                const novaMaquina = seletor.value;

                if (!novaMaquina) return;

                const novaUrl = new URL(
                    window.location.href
                );

                novaUrl.searchParams.set(
                    "idMaquina",
                    novaMaquina
                );

                window.location.assign(
                    novaUrl.href
                );
            });


            // ==========================================
            // CONFIRMAR SELEÇÃO
            // ==========================================

            if (idMaquina === null) {

                if (mensagem) {

                    mensagem.textContent =
                        "Selecione a máquina que deseja monitorar.";
                }

                resolve(null);

                return;
            }

            seletor.value = String(idMaquina);

            url.searchParams.set(
                "idMaquina",
                idMaquina
            );

            window.history.replaceState(
                null,
                "",
                url.href
            );

            atualizarNavegacao(idMaquina);

            if (mensagem) {
                mensagem.textContent = "";
            }

            console.log("Contexto da dashboard:", {

                idEmpresa,
                idMaquina

            });

            resolve({

                idEmpresa,
                idMaquina

            });

        } catch (erro) {

            console.error(
                "Erro ao carregar máquinas:",
                erro
            );

            seletor.disabled = true;

            seletor.replaceChildren(
                new Option("Máquinas indisponíveis", "")
            );

            if (mensagem) {

                mensagem.textContent =
                    "Não foi possível consultar as máquinas.";
            }

            resolve(null);
        }
    });
});