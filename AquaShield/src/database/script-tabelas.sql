DROP DATABASE IF EXISTS aquashield;
CREATE DATABASE aquashield;
USE aquashield;

CREATE TABLE empresa (
    id INT NOT NULL AUTO_INCREMENT,
    razao_social VARCHAR(100) NOT NULL,
    nome_fantasia VARCHAR(100) NOT NULL,
    cnpj CHAR(14) NOT NULL UNIQUE,
    data_cadastro DATETIME NOT NULL,
    PRIMARY KEY (id)
);

CREATE TABLE cargo (
    id INT NOT NULL AUTO_INCREMENT,
    nome VARCHAR(45) NOT NULL,
    PRIMARY KEY (id)
);

CREATE TABLE medida (
    id INT NOT NULL AUTO_INCREMENT,
    unidade_medida VARCHAR(45) NOT NULL,
    PRIMARY KEY (id)
);

CREATE TABLE status_maquina (
    id INT NOT NULL AUTO_INCREMENT,
    estado VARCHAR(15) NOT NULL,
    PRIMARY KEY (id)
);

CREATE TABLE descricao_alerta (
    id INT NOT NULL AUTO_INCREMENT,
    status_alerta VARCHAR(45) NOT NULL,
    PRIMARY KEY (id)
);

CREATE TABLE definicao_alerta (
    id INT NOT NULL AUTO_INCREMENT,
    valor_limite DECIMAL(10,2) NOT NULL,
    fk_alerta_descricao INT NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_definicao_descricao FOREIGN KEY (fk_alerta_descricao) REFERENCES descricao_alerta (id)
);

CREATE TABLE usuario (
    id INT NOT NULL AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(50) NOT NULL UNIQUE,
    senha VARCHAR(100) NOT NULL,
    telefone VARCHAR(11) NULL UNIQUE,
    data_cadastro DATETIME NOT NULL,
    status_atual VARCHAR(15) NOT NULL,
    fk_empresa INT NOT NULL,
    fk_cargo INT NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_usuario_empresa FOREIGN KEY (fk_empresa) REFERENCES empresa (id),
    CONSTRAINT fk_usuario_cargo FOREIGN KEY (fk_cargo) REFERENCES cargo (id)
);

CREATE TABLE cco (
    id INT NOT NULL AUTO_INCREMENT,
    nome VARCHAR(150) NOT NULL,
    pais VARCHAR(100) NOT NULL,
    cep CHAR(8) NOT NULL,
    uf CHAR(2) NOT NULL,
    fk_empresa INT NOT NULL,
    ativo TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    CONSTRAINT fk_cco_empresa FOREIGN KEY (fk_empresa) REFERENCES empresa (id)
);

CREATE TABLE tipo_componente (
    id INT NOT NULL AUTO_INCREMENT,
    tipo VARCHAR(30) NOT NULL,
    fk_medida INT NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_tipo_componente_medida FOREIGN KEY (fk_medida) REFERENCES medida (id)
);

CREATE TABLE eta (
    id INT NOT NULL AUTO_INCREMENT,
    pais VARCHAR(100) NOT NULL,
    uf CHAR(2) NOT NULL,
    cep CHAR(8) NOT NULL,
    fk_cco INT NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_eta_cco FOREIGN KEY (fk_cco) REFERENCES cco (id)
);

CREATE TABLE componente (
    id INT NOT NULL AUTO_INCREMENT,
    valor_maximo DOUBLE NOT NULL,
    fk_tipoComponente INT NOT NULL,
    fk_definicaoAlerta INT NOT NULL,
    fk_definicaoAlertaCritico INT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_componente_tipoComponente FOREIGN KEY (fk_tipoComponente) REFERENCES tipo_componente (id),
    CONSTRAINT fk_componente_definicaoAlerta FOREIGN KEY (fk_definicaoAlerta) REFERENCES definicao_alerta (id),
    CONSTRAINT fk_componente_definicaoAlertaCritico FOREIGN KEY (fk_definicaoAlertaCritico) REFERENCES definicao_alerta (id)
);

CREATE TABLE maquina (
    id INT NOT NULL AUTO_INCREMENT,
    hostname VARCHAR(100) NOT NULL,
    mac_address VARCHAR(17) NOT NULL,
    sistema_operacional VARCHAR(45) NOT NULL,
    versao_so VARCHAR(45) NOT NULL,
    data_cadastro DATETIME NOT NULL,
    fk_eta INT NOT NULL,
    ativo TINYINT(1) NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    CONSTRAINT fk_maquina_eta FOREIGN KEY (fk_eta) REFERENCES eta (id)
);

CREATE TABLE configuracao (
    fk_maquina INT NOT NULL,
    fk_componente INT NOT NULL,
    fk_statusMaquina INT NOT NULL,
    PRIMARY KEY (fk_maquina, fk_componente),
    CONSTRAINT fk_configuracao_maquina FOREIGN KEY (fk_maquina) REFERENCES maquina (id),
    CONSTRAINT fk_configuracao_componente FOREIGN KEY (fk_componente) REFERENCES componente (id),
    CONSTRAINT fk_configuracao_statusMaquina FOREIGN KEY (fk_statusMaquina) REFERENCES status_maquina (id)
);

CREATE TABLE leitura (
    id INT NOT NULL AUTO_INCREMENT,
    valor DOUBLE NOT NULL,
    data_hora DATETIME NOT NULL,
    fk_medida INT NOT NULL,
    configuracao_fk_maquina INT NOT NULL,
    configuracao_fk_componente INT NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_leitura_medida FOREIGN KEY (fk_medida) REFERENCES medida (id),
    CONSTRAINT fk_leitura_configuracao FOREIGN KEY (configuracao_fk_maquina, configuracao_fk_componente) REFERENCES configuracao (fk_maquina, fk_componente)
);

CREATE TABLE leitura_alerta (
    fk_leitura INT NOT NULL,
    fk_definicaoAlerta INT NOT NULL,
    PRIMARY KEY (fk_leitura, fk_definicaoAlerta),
    CONSTRAINT fk_leitura_alerta_leitura FOREIGN KEY (fk_leitura) REFERENCES leitura (id),
    CONSTRAINT fk_leitura_alerta_definicaoAlerta FOREIGN KEY (fk_definicaoAlerta) REFERENCES definicao_alerta (id)
);


CREATE TABLE historico_alteracao (
    id INT NOT NULL AUTO_INCREMENT,
    acao VARCHAR(45) NOT NULL,
    descricao VARCHAR(255) NOT NULL,
    componente VARCHAR(45) DEFAULT '-',
    data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    fk_maquina INT NOT NULL,
    fk_usuario INT NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT fk_historico_maquina FOREIGN KEY (fk_maquina) REFERENCES maquina (id),
    CONSTRAINT fk_historico_usuario FOREIGN KEY (fk_usuario) REFERENCES usuario (id)
);

CREATE TABLE slack (
    id INT NOT NULL AUTO_INCREMENT,
    fk_maquina INT NOT NULL,
    fk_componente INT NOT NULL,
    nivelAlerta VARCHAR(30) NOT NULL,
    valorIdentificado DECIMAL(10,2) NOT NULL,
    limiteConfigurado DECIMAL(10,2) NOT NULL,
    dataEnvio DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    CONSTRAINT fk_slack_maquina FOREIGN KEY (fk_maquina) REFERENCES maquina(id),
    CONSTRAINT fk_slack_componente FOREIGN KEY (fk_componente) REFERENCES componente(id)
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

<<<<<<< HEAD
=======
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
PRIMARY KEY (id),
UNIQUE KEY idx_telemetria_data_hora (data_hora),
CONSTRAINT fk_diagnostico_telemetria_maquina FOREIGN KEY (fk_maquina) REFERENCES maquina (id)
);

<<<<<<< HEAD
>>>>>>> origin/JuliaDashboard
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

CREATE TABLE IF NOT EXISTS processo_captura (
id INT NOT NULL AUTO_INCREMENT,
fk_maquina INT NOT NULL,
nome VARCHAR(100) NOT NULL,
cpu_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
ram_mb DECIMAL(10,2) NOT NULL DEFAULT 0,
ram_pct DECIMAL(5,2) NOT NULL DEFAULT 0,
qtd_instancias INT NOT NULL DEFAULT 1,
data_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
PRIMARY KEY (id),
KEY idx_processo_maquina_data (fk_maquina, data_hora),
KEY idx_processo_data (data_hora),
CONSTRAINT fk_processo_captura_maquina FOREIGN KEY (fk_maquina) REFERENCES maquina (id)
);

INSERT INTO empresa (razao_social, nome_fantasia, cnpj, data_cadastro)
VALUES ('AquaShield Ltda', 'AquaShield', '12345678000199', NOW());

INSERT INTO cco (nome, pais, cep, uf, fk_empresa, ativo)
VALUES ('CCO Central São Paulo', 'Brasil', '01001000', 'SP', 1, 1);

INSERT INTO eta (pais, uf, cep, fk_cco)
VALUES ('Brasil', 'SP', '01001000', 1);

INSERT INTO cargo (nome) VALUES 
('Gestor'),
('Analista'),
('Operador');

INSERT INTO usuario (nome, email, senha, telefone, data_cadastro, status_atual, fk_empresa, fk_cargo)
VALUES 
('Ana Costa', 'ana.costa@aquashield.com', '123', NULL, NOW(), 'Ativo', 1, 1),
('Carlos Costa', 'funcionarioCarlos@aquashield.com', '123', NULL, NOW(), 'Ativo', 1, 3);

INSERT INTO medida (id, unidade_medida) VALUES 
(1, '%'),
(2, 'GB'),
(3, '°C'),
(4, 'MHz'),
(5, 'Booleano'),
(6, 'Mbps');

INSERT INTO status_maquina (id, estado) VALUES 
(1, 'Ativo'),
(2, 'Inativo'),
(3, 'Manutenção'),
(4, 'Desconectada');

INSERT INTO descricao_alerta (id, status_alerta) VALUES 
(1, 'Atenção'),
(2, 'Crítico');

INSERT INTO definicao_alerta (id, valor_limite, fk_alerta_descricao) VALUES 
(1, 50.00, 1), -- CPU / Rede Atenção
(2, 60.00, 1), -- RAM Atenção
(3, 80.00, 1), -- Disco Atenção
(4, 50.00, 1), -- Padrão extra Atenção
(5, 80.00, 2), -- CPU / RAM / Rede Crítico
(6, 90.00, 2); -- Disco Crítico

INSERT INTO tipo_componente (id, tipo, fk_medida) VALUES 
(1, 'CPU', 1),
(2, 'RAM', 1),
(3, 'Disco', 1),
(4, 'Rede', 6),
(5, 'Temperatura CPU', 3),
(6, 'Frequência CPU', 4),
(7, 'Dispositivo USB', 5);

INSERT INTO componente (valor_maximo, fk_tipoComponente, fk_definicaoAlerta, fk_definicaoAlertaCritico) VALUES
(100, 1, 1, 5), -- CPU (Atenção 50%, Crítico 80%)
(100, 2, 2, 5), -- RAM (Atenção 60%, Crítico 80%)
(100, 3, 3, 6); -- Disco (Atenção 80%, Crítico 90%)

INSERT INTO componente (valor_maximo, fk_tipoComponente, fk_definicaoAlerta, fk_definicaoAlertaCritico) VALUES
(100, 4, 1, 5);
 
INSERT INTO empresa VALUES
(1,"Sabesp","1234567891011121314","sabesp@gmail.com");
 
