import { QueryInterface, DataTypes } from "sequelize";

// Conexão escolhida para enviar o agendamento. Antes ele sempre saía pela
// conexão padrão — que podia ser a de simulação (fake), marcando ENVIADA sem
// a mensagem nunca chegar ao cliente.
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Schedules", "whatsappId", {
      type: DataTypes.INTEGER,
      references: { model: "Whatsapps", key: "id" },
      onUpdate: "CASCADE",
      onDelete: "SET NULL",
      allowNull: true
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Schedules", "whatsappId");
  }
};
