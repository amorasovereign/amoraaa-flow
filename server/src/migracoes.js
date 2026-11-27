// Colunas novas em tabelas que já existem. O sequelize.sync() só cria tabelas
// que faltam; colunas acrescentadas depois entram aqui, uma vez, sem apagar dados.
const { DataTypes } = require("sequelize");
const { sequelize } = require("./models");

const COLUNAS = [
  { tabela: "negocios", coluna: "usaAssinaturas", tipo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false } },
  { tabela: "assinaturas", coluna: "planoId", tipo: { type: DataTypes.INTEGER, allowNull: true } },
  { tabela: "assinaturas", coluna: "valor", tipo: { type: DataTypes.DECIMAL(10, 2), allowNull: true } },
  { tabela: "assinaturas", coluna: "diaVencimento", tipo: { type: DataTypes.INTEGER, allowNull: true } },
];

module.exports = async function garantirColunas() {
  const qi = sequelize.getQueryInterface();
  for (const { tabela, coluna, tipo } of COLUNAS) {
    const existentes = await qi.describeTable(tabela);
    if (!existentes[coluna]) {
      await qi.addColumn(tabela, coluna, tipo);
      console.log(`[migração] coluna ${tabela}.${coluna} criada`);
    }
  }
};
