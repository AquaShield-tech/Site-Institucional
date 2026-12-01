DROP DATABASE IF EXISTS aquashield;
CREATE DATABASE IF NOT EXISTS aquashield;
USE aquashield;

CREATE TABLE empresa (
    idEmpresa INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    cnpj CHAR(14),
    email VARCHAR(50)
); 

CREATE TABLE CCO (
idCCO INT PRIMARY KEY AUTO_INCREMENT,
nome VARCHAR(150),
pais VARCHAR(100),
estado VARCHAR(100),
cep CHAR(8),
FkEmpresa INT,
CONSTRAINT fkCCOempresa FOREIGN KEY(fkEmpresa) REFERENCES empresa(idEmpresa)
);

CREATE TABLE ETA(
idETA INT PRIMARY KEY AUTO_INCREMENT,
pais VARCHAR(100),
numero VARCHAR(150),
estado VARCHAR(100),
rua VARCHAR(50),
CEP CHAR(8),
fkCCO INT ,
CONSTRAINT fkCCOETA FOREIGN KEY(fkCCO) REFERENCES CCO(idCCO)
);


CREATE TABLE usuario (
idUsuario INT PRIMARY KEY AUTO_INCREMENT,
nome VARCHAR(50),
email VARCHAR(50),
senha VARCHAR(50),
cargo VARCHAR(100)NOT NULL CHECK (cargo IN ("Gestor", "Técnico", "Controlador")),
fkCCO int,
fkEmpresa INT,
fkETA INT,
CONSTRAINT fkUsuarioCCO FOREIGN KEY (fkCCO) REFERENCES CCO(idCCO),
CONSTRAINT fkUsuarioEmpresa FOREIGN KEY (fkEmpresa) REFERENCES empresa(idEmpresa),
CONSTRAINT fkUsuarioETA FOREIGN KEY (fkETA) REFERENCES ETA(idETA)
);


CREATE TABLE maquina(
idMaquina INT PRIMARY KEY AUTO_INCREMENT,
numeracao VARCHAR(100),
IPMac CHAR(12),
fkETA INT,
CONSTRAINT fkMaquinaETA FOREIGN KEY (fkETA) REFERENCES ETA(idETA));


CREATE TABLE componente(
idComponente INT PRIMARY KEY AUTO_INCREMENT,
nomeComponente VARCHAR(50),
unidadeMedida VARCHAR(100)
);


CREATE TABLE registro(
idRegistro INT PRIMARY KEY AUTO_INCREMENT,
fkMaquina INT,
fkComponente INT,
valorCaptura VARCHAR(500),
valorMaximo VARCHAR(100),
dtHora DATETIME DEFAULT CURRENT_TIMESTAMP,
CONSTRAINT fkMaquinaEmpresaRegistro FOREIGN KEY (fkMaquina) REFERENCES maquina(idMaquina),
CONSTRAINT fkComponente FOREIGN KEY (fkComponente) REFERENCES Componente(idComponente)
);

CREATE TABLE alertas (
    idAlertas INT PRIMARY KEY AUTO_INCREMENT,
    fkMaquina INT,
    fkComponente INT,
    descricao VARCHAR(100),
    nivel VARCHAR(45),
    dtHora DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fkAlertasMaquina FOREIGN KEY (fkMaquina) REFERENCES maquina(idMaquina),
    CONSTRAINT fkAlertasComponente FOREIGN KEY (fkComponente) REFERENCES componente(idComponente)
);

CREATE TABLE diagnostico_telemetria (
id INT NOT NULL AUTO_INCREMENT,
fk_maquina INT NOT NULL,
data_hora DATETIME NOT NULL,
cpu_uso_pct DECIMAL(5,2) NULL,
cpu_iowait_pct DECIMAL(5,2) NULL,
ram_uso_pct DECIMAL(5,2) NULL,
swap_uso_pct DECIMAL(5,2) NULL,
disco_uso_pct DECIMAL(5,2) NULL,
disco_atividade_pct DECIMAL(5,2) NULL,
disco_latencia_leitura_ms DECIMAL(8,2) NULL,
disco_latencia_escrita_ms DECIMAL(8,2) NULL,
rede_download_mbps DECIMAL(10,2) NULL,
rede_upload_mbps DECIMAL(10,2) NULL,
rede_latencia_ms DECIMAL(8,2) NULL,
rede_erros_pacotes INT NULL,
PRIMARY KEY (id),
UNIQUE KEY idx_telemetria_data_hora (data_hora),
CONSTRAINT fk_diagnostico_telemetria_maquina FOREIGN KEY (fk_maquina) REFERENCES maquina (id)
);

CREATE TABLE IF NOT EXISTS episodio_gargalo (
id INT NOT NULL AUTO_INCREMENT,
fk_maquina INT NOT NULL,
data_hora_inicio DATETIME NOT NULL,
data_hora_fim DATETIME NULL,
componente_principal VARCHAR(30) NOT NULL,
componentes_correlacionados VARCHAR(120) NULL,
severidade VARCHAR(20) NOT NULL,
status_investigacao VARCHAR(30) NOT NULL DEFAULT 'Aberto',
diagnostico_analista TEXT NULL,
fk_usuario_analista INT NULL,
PRIMARY KEY (id),
KEY idx_episodio_maquina_inicio (fk_maquina, data_hora_inicio),
KEY idx_episodio_status (status_investigacao),
CONSTRAINT fk_episodio_gargalo_maquina
FOREIGN KEY (fk_maquina) REFERENCES maquina (id),
CONSTRAINT fk_episodio_gargalo_usuario FOREIGN KEY (fk_usuario_analista) REFERENCES usuario (id)
);

INSERT INTO empresa VALUES
(1,"Sabesp","1234567891011121314","sabesp@gmail.com");