function carregarMaquinas() {
    const idEmpresa = sessionStorage.FK_EMPRESA;
    const tbody = document.getElementById("tbody_maquinas_cpu");
    const contador = document.getElementById("contador_maquinas");

    if (!idEmpresa) {
        if (contador) contador.innerText = "Sessão inválida";
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="text-align: center; color: #c65353;">
                        Empresa não identificada na sessão. Faça login novamente.
                    </td>
                </tr>
            `;
        }
        return;
    }

    fetch(`/maquina/listar/${idEmpresa}`, {
        method: "GET",
        headers: { "Content-Type": "application/json" }
    })
        .then(function (resposta) {
            if (resposta.status === 204) {
                contador.innerText = "0 servidores";
                tbody.innerHTML = `
                    <tr>
                        <td colspan="5" style="text-align: center; color: #6f8596;">
                            Nenhuma máquina cadastrada para esta empresa.
                        </td>
                    </tr>
                `;
                return null;
            }
            if (!resposta.ok) {
                throw new Error(`Erro HTTP ${resposta.status}`);
            }
            return resposta.json();
        })
        .then(function (lista) {
            if (!lista) return;

            if (lista.length === 0) {
                contador.innerText = "0 servidores";
                tbody.innerHTML = `
                    <tr>
                        <td colspan="5" style="text-align: center; color: #6f8596;">
                            Nenhuma máquina cadastrada no banco de dados.
                        </td>
                    </tr>
                `;
                return;
            }

            contador.innerText = `${lista.length} servidor(es)`;
            let html = "";

            for (let i = 0; i < lista.length; i++) {
                const m = lista[i];
                const inativa = Number(m.is_inativa) > 0;
                const classeStatus = inativa ? "critica" : "normal";
                const textoStatus = inativa ? "Inativa" : "Cadastrada";

                html += `
                    <tr>
                        <td>#${m.id}</td>
                        <td><strong>${m.hostname}</strong></td>
                        <td>Servidor SCADA • ETA</td>
                        <td><span class="status ${classeStatus}">${textoStatus}</span></td>
                        <td>
                            <a class="ver_dashboard" href="#" onclick="abrirDashboardCpu(${m.id}, '${m.hostname}'); return false;">
                                Analisar CPU →
                            </a>
                        </td>
                    </tr>
                `;
            }

            tbody.innerHTML = html;
        })
        .catch(function (erro) {
            console.error("Erro ao listar máquinas:", erro);
            if (contador) contador.innerText = "Erro ao carregar";
            if (tbody) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="5" style="text-align: center; color: #c65353;">
                            Não foi possível carregar as máquinas do banco de dados.
                        </td>
                    </tr>
                `;
            }
        });
}

function abrirDashboardCpu(idMaquina, hostname) {
    // Armazena identificação da máquina na sessão para exibição imediata no banner
    sessionStorage.ID_MAQUINA = idMaquina;
    sessionStorage.HOSTNAME_MAQUINA = hostname;
    sessionStorage.ID_MAQUINA_CPU = idMaquina;
    sessionStorage.HOSTNAME_MAQUINA_CPU = hostname;

    // Passa o ID também via query string para suportar recarregamento da aba
    window.location.href = `dashboard_cpu.html?id=${idMaquina}`;
}