import { QueryInterface, DataTypes } from "sequelize";

// Quem vê os contatos que chegaram por esta conexão:
// - "company": toda a empresa (comportamento antigo, padrão)
// - "queues": só admin e quem atende as filas desta conexão
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Whatsapps", "contactsVisibility", {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "company"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Whatsapps", "contactsVisibility");
  }
};
