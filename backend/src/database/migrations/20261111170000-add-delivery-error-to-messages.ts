import { QueryInterface, DataTypes } from "sequelize";

// Motivo de falha de entrega informado pelo canal (ex.: webhook de status
// "failed" da Meta). Só é preenchido junto com ack = -1 (MESSAGE_ACK_FAILED).
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface.addColumn("Messages", "deliveryError", {
      type: DataTypes.STRING(500),
      allowNull: true
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface.removeColumn("Messages", "deliveryError");
  }
};
