import { ChannelProvider } from "./ChannelProvider";
import { BaileysChannelProvider } from "./BaileysChannelProvider";
import {
  MetaCloudApiChannelProvider,
  resolveApiVersion
} from "./MetaCloudApiChannelProvider";
import Whatsapp from "../../models/Whatsapp";
import AppError from "../../errors/AppError";
import { decrypt } from "../../helpers/crypto";

export { resolveApiVersion };

export class ChannelProviderFactory {
  static getProvider(whatsapp: Whatsapp): ChannelProvider {
    const providerType = whatsapp.provider || "baileys";

    if (providerType === "meta_cloud" || providerType === "meta") {
      const accessToken = whatsapp.token ? decrypt(whatsapp.token) : "";
      if (!whatsapp.phoneNumberId || !accessToken) {
        throw new AppError("ERR_META_CLOUD_CREDENTIALS_MISSING");
      }

      return new MetaCloudApiChannelProvider({
        phoneNumberId: whatsapp.phoneNumberId,
        wabaId: whatsapp.wabaId,
        accessToken,
        apiVersion: resolveApiVersion(whatsapp.apiVersion)
      });
    }

    // Default to Baileys provider
    return new BaileysChannelProvider(whatsapp.id);
  }
}
