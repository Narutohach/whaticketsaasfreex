import { QueryInterface, DataTypes } from "sequelize";

// Conexões da API oficial em que o número está no app da Meta do PRÓPRIO
// cliente (e não no app da Hacto): o webhook chega assinado com o App Secret
// do cliente e a verificação usa o verify token que ele cadastrou lá.
// metaAppSecret é guardado criptografado (helpers/crypto).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Whatsapps", "metaAppSecret", {
      type: DataTypes.TEXT,
      allowNull: true
    });
    await queryInterface.addColumn("Whatsapps", "metaVerifyToken", {
      type: DataTypes.STRING,
      allowNull: true
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Whatsapps", "metaVerifyToken");
    await queryInterface.removeColumn("Whatsapps", "metaAppSecret");
  }
};
