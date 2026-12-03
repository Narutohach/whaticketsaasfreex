import { QueryInterface } from "sequelize";

/**
 * Corrige instalações que chegaram a executar a primeira versão da
 * migration com unicidade global. Ramais só precisam ser únicos por empresa.
 */
module.exports = {
  up: async (queryInterface: QueryInterface) => {
    await queryInterface
      .removeIndex("Users", "users_sip_extension_idx")
      .catch(() => undefined);

    await queryInterface.addIndex("Users", ["companyId", "sipExtension"], {
      name: "users_sip_extension_idx",
      unique: true
    });
  },

  down: async (queryInterface: QueryInterface) => {
    await queryInterface
      .removeIndex("Users", "users_sip_extension_idx")
      .catch(() => undefined);

    await queryInterface.addIndex("Users", ["sipExtension"], {
      name: "users_sip_extension_idx",
      unique: true
    });
  }
};
