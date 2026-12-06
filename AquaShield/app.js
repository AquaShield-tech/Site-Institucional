
// var ambiente_processo = 'producao';
var ambiente_processo = 'desenvolvimento';

var caminho_env = ambiente_processo === 'producao' ? '.env' : '.env.dev';

require("dotenv").config({ path: caminho_env });

var express = require("express");
var cors = require("cors");
var path = require("path");
var PORTA_APP = process.env.APP_PORT;
var HOST_APP = process.env.APP_HOST;

var app = express();

var indexRouter = require("./src/routes/index");
var usuarioRouter = require("./src/routes/usuarios");
var avisosRouter = require("./src/routes/avisos");
var medidasRouter = require("./src/routes/medidas");
var aquariosRouter = require("./src/routes/aquarios");
var empresasRouter = require("./src/routes/empresas");
var maquinaRounter = require("./src/routes/maquina");
var ccoRouter = require("./src/routes/cco");
var visaoGeralRouter = require("./src/routes/visaoGeral");
var cpuRouter = require("./src/routes/cpu.js");

var pedroDashRouter = require("./src/routes/pedroDashRoutes");
var configuracaoRouter = require("./src/routes/configuracao");
var historicoRouter = require("./src/routes/historico");
var redeRouter = require("./src/routes/rede");
var gestorRouter = require("./src/routes/gestor");
var diagnosticoRouter = require("./src/routes/diagnostico");
var discoRouter = require("./src/routes/disco");

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

app.get("/dashboard/diagnostico.html", function (req, res) {
    res.redirect("/diagnostico.html");
});

app.use(express.static(path.join(__dirname, "public")));









app.use(cors());

app.use("/", indexRouter);
app.use("/usuarios", usuarioRouter);
app.use("/avisos", avisosRouter);
app.use("/medidas", medidasRouter);
app.use("/aquarios", aquariosRouter);
app.use("/empresas", empresasRouter);
app.use("/maquina", maquinaRounter);
app.use("/cco", ccoRouter);
app.use("/visaoGeral", visaoGeralRouter);

app.use("/pedroDash", pedroDashRouter);
app.use("/configuracao", configuracaoRouter);
app.use("/historico", historicoRouter);
app.use("/rede", redeRouter);
app.use("/gestor", gestorRouter);
app.use("/cpu", cpuRouter);
app.use("/diagnostico", diagnosticoRouter);

app.use("/disco", discoRouter);
app.listen(PORTA_APP, function () {
    console.log(`
    ##   ##  ######   #####             ####       ##     ######     ##              ##  ##    ####    ######
    ##   ##  ##       ##  ##            ## ##     ####      ##      ####             ##  ##     ##         ##
    ##   ##  ##       ##  ##            ##  ##   ##  ##     ##     ##  ##            ##  ##     ##        ##
    ## # ##  ####     #####    ######   ##  ##   ######     ##     ######   ######   ##  ##     ##       ##
    #######  ##       ##  ##            ##  ##   ##  ##     ##     ##  ##            ##  ##     ##      ##
    ### ###  ##       ##  ##            ## ##    ##  ##     ##     ##  ##             ####      ##     ##
    ##   ##  ######   #####             ####     ##  ##     ##     ##  ##              ##      ####    ######

    \n\n\n
    Servidor do seu site já está rodando! Acesse o caminho a seguir para visualizar .: http://localhost:${PORTA_APP} :.

    Você está rodando sua aplicação em ambiente de .:${process.env.AMBIENTE_PROCESSO}:.

    \tSe .:desenvolvimento:. você está se conectando ao banco local.
    \tSe .:producao:. você está se conectando ao banco remoto.

    \t\tPara alterar o ambiente, comente ou descomente as linhas 1 ou 2 no arquivo 'app.js'

    `);
});
