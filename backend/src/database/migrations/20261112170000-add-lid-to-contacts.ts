import { QueryInterface, DataTypes } from "sequelize";

// LID (identificador de privacidade do WhatsApp, ex.: 201348167544980@lid)
// separado do telefone. Antes o LID era gravado em `number`, então a tela de
// Contatos mostrava um "número" que não é o telefone da pessoa.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Contacts", "lid", {
      type: DataTypes.STRING,
      allowNull: true
    });
    await queryInterface.addIndex("Contacts", ["companyId", "lid"], {
      name: "contacts_company_lid_idx"
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeIndex("Contacts", "contacts_company_lid_idx");
    await queryInterface.removeColumn("Contacts", "lid");
  }
};
