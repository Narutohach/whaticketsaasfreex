import { Request, Response } from "express";
import ImportContactsService from "../services/WbotServices/ImportContactsService";

export const store = async (req: Request, res: Response): Promise<Response> => {
  const { companyId, id: userId } = req.user;

  const result = await ImportContactsService(companyId, userId);

  return res.status(200).json({ message: "contacts imported", ...result });
};
