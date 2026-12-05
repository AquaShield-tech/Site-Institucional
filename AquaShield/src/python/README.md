# Envio do resumo em PDF para o Slack

A tela **Visão Geral do Gestor** tem o botão **Enviar no Slack**. O navegador gera o PDF e envia
para o servidor (`POST /gestor/slack`), que chama este script Python para postar o arquivo no canal.

## Configuração (uma vez)

1. Em https://api.slack.com/apps crie um app (From scratch) no seu workspace.
2. Em **OAuth & Permissions**, adicione os *Bot Token Scopes* `files:write` e `chat:write`
   e clique em **Install to Workspace**. Copie o *Bot User OAuth Token* (`xoxb-...`).
3. No Slack, convide o bot para o canal: `/invite @nome-do-bot`.
4. Pegue o ID do canal (clique no nome do canal > rodapé da janela de detalhes, algo como `C0123456789`).
5. No `.env.dev` (e no `.env` de produção) preencha:

```
SLACK_BOT_TOKEN=xoxb-...
SLACK_CHANNEL_ID=C0123456789
```

6. O servidor precisa ter **Python 3.8+** instalado (nenhum pacote extra: o script usa só a biblioteca
   padrão). Se o comando não for `python3` (Linux/macOS) ou `python` (Windows), defina `PYTHON_CMD`.

Não coloque o token no código nem no GitHub.

## Teste pela linha de comando

```
python enviar_resumo_slack.py caminho/do/resumo.pdf --mensagem "teste"
```

A saída é uma linha JSON (`{"ok": true, ...}` ou `{"ok": false, "erro": "..."}`).

## Relatório RAM da `dash_pedro`

O endpoint `/pedroDash/relatorio-slack` passa os dados RAM consultados pelo servidor para
`src/scripts/gerar_relatorio_ram.py`, que monta o PDF e o envia ao Slack. Esse script usa
`SLACK_BOT_TOKEN` e `SLACK_CHANNEL_ID` herdados do processo Node e não altera nem compartilha
o fluxo de CPU de `gerar_relatorio_cpu.py`.

Instale as dependências do relatório RAM no ambiente Python usado pelo servidor:

```
python -m pip install -r src/scripts/requirements-ram.txt
```

O botão **Enviar PDF ao Slack** envia o período e a máquina selecionados na dashboard.
