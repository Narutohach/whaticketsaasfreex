import { QueryInterface, DataTypes } from "sequelize";

// Campanhas em conexões da API oficial (Meta Cloud API) só podem iniciar
// conversa com template aprovado. templateVariables guarda, em JSON, os
// textos das variáveis {{1}}, {{2}}... do corpo (aceitam {nome}, {numero} etc.).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Campaigns", "templateName", {
      type: DataTypes.STRING,
      allowNull: true
    });
    await queryInterface.addColumn("Campaigns", "templateLanguage", {
      type: DataTypes.STRING,
      allowNull: true
    });
    await queryInterface.addColumn("Campaigns", "templateVariables", {
      type: DataTypes.TEXT,
      allowNull: true
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Campaigns", "templateVariables");
    await queryInterface.removeColumn("Campaigns", "templateLanguage");
    await queryInterface.removeColumn("Campaigns", "templateName");
  }
};
