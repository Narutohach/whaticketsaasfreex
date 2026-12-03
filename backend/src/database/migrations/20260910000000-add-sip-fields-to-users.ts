import { QueryInterface, DataTypes } from "sequelize";

interface ExistingColumns {
  [key: string]: any;
}

module.exports = {
  up: async (queryInterface: QueryInterface) => {
    const tableInfo: ExistingColumns = await queryInterface.describeTable(
      "Users"
    );

    if (!tableInfo.sipExtension) {
      await queryInterface.addColumn("Users", "sipExtension", {
        type: DataTypes.STRING,
        allowNull: true
      });
    }

    if (!tableInfo.sipPassword) {
      // Guarda a senha SIP cifrada (AES-256-GCM, helpers/crypto.ts) — nunca em
      // texto plano, pois é a credencial que autentica o ramal no PABX.
      await queryInterface.addColumn("Users", "sipPassword", {
        type: DataTypes.TEXT,
        allowNull: true
      });
    }

    await queryInterface
      .addIndex("Users", ["companyId", "sipExtension"], {
        name: "users_sip_extension_idx",
        unique: true,
        where: { sipExtension: { [require("sequelize").Op.ne]: null } }
      })
      .catch(() => {
        // Índice único parcial não suportado (ex.: MySQL) — segue sem ele;
        // a checagem de unicidade fica a cargo do service.
      });
  },
  down: async (queryInterface: QueryInterface) => {
    await queryInterface
      .removeIndex("Users", "users_sip_extension_idx")
      .catch(() => {});
    await queryInterface.removeColumn("Users", "sipPassword");
    await queryInterface.removeColumn("Users", "sipExtension");
  }
};
