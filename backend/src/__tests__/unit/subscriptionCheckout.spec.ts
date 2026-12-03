const mockInvoiceFindOne = jest.fn();
const mockInvoiceFindByPk = jest.fn();
const mockCompanyFindByPk = jest.fn();
const mockCreateCharge = jest.fn();
const mockDetailCharge = jest.fn();

jest.mock("gn-api-sdk-typescript", () =>
  jest.fn(() => ({
    pixCreateImmediateCharge: (...a: unknown[]) => mockCreateCharge(...a),
    pixGenerateQRCode: jest.fn().mockResolvedValue({ qrcode: "000201" }),
    pixDetailCharge: (...a: unknown[]) => mockDetailCharge(...a)
  }))
);
jest.mock("../../config/Gn", () => ({}));
jest.mock("../../models/Invoices", () => ({
  findOne: (...a: unknown[]) => mockInvoiceFindOne(...a),
  findByPk: (...a: unknown[]) => mockInvoiceFindByPk(...a)
}));
jest.mock("../../models/Company", () => ({
  findByPk: (...a: unknown[]) => mockCompanyFindByPk(...a)
}));
jest.mock("../../models/Subscriptions", () => ({}));
jest.mock("../../services/UserServices/UpdateUserService", () => jest.fn());
jest.mock("../../database", () => ({
  transaction: async (fn: (t: unknown) => Promise<void>) => fn({})
}));
jest.mock("../../libs/socket", () => ({
  getIO: () => ({ to: () => ({ emit: jest.fn() }) })
}));

// eslint-disable-next-line import/first -- precisa vir depois dos jest.mock acima
import { createSubscription, webhook } from "../../controllers/SubscriptionController";

const res = () => {
  const r: any = {};
  r.json = jest.fn().mockReturnValue(r);
  return r;
};

const checkoutReq = (body: Record<string, unknown>) =>
  ({
    user: { companyId: 5 },
    body: { price: "1", users: "1", connections: "1", ...body }
  }) as any;

describe("SubscriptionController.createSubscription", () => {
  beforeEach(() => jest.clearAllMocks());

  it("cobra o valor da fatura, ignorando o price do navegador", async () => {
    mockInvoiceFindOne.mockResolvedValue({ id: 9, companyId: 5, value: 149.9, status: "open" });
    mockCreateCharge.mockResolvedValue({ loc: { id: 1 } });

    await createSubscription(checkoutReq({ price: 1, invoiceId: 9 }), res());

    expect(mockInvoiceFindOne).toHaveBeenCalledWith({ where: { id: 9, companyId: 5 } });
    expect(mockCreateCharge.mock.calls[0][1].valor.original).toBe("149.90");
    expect(mockCreateCharge.mock.calls[0][1].solicitacaoPagador).toBe("#Fatura:9");
  });

  it("recusa fatura de outra empresa", async () => {
    mockInvoiceFindOne.mockResolvedValue(null);
    await expect(createSubscription(checkoutReq({ invoiceId: 77 }), res())).rejects.toMatchObject({
      message: "ERR_INVOICE_NOT_FOUND"
    });
    expect(mockCreateCharge).not.toHaveBeenCalled();
  });

  it("recusa fatura já paga", async () => {
    mockInvoiceFindOne.mockResolvedValue({ id: 9, companyId: 5, value: 10, status: "paid" });
    await expect(createSubscription(checkoutReq({ invoiceId: 9 }), res())).rejects.toMatchObject({
      message: "ERR_INVOICE_ALREADY_PAID"
    });
  });
});

describe("SubscriptionController.webhook", () => {
  beforeEach(() => jest.clearAllMocks());

  it("não quita fatura quando o Pix pago é menor que o valor", async () => {
    const invoice = { id: 9, companyId: 5, value: 149.9, status: "open", update: jest.fn() };
    mockInvoiceFindByPk.mockResolvedValue(invoice);
    mockDetailCharge.mockResolvedValue({
      status: "CONCLUIDA",
      solicitacaoPagador: "#Fatura:9",
      valor: { original: "1.00" }
    });

    await webhook({ params: {}, body: { pix: [{ txid: "T1" }] } } as any, res());

    expect(invoice.update).not.toHaveBeenCalled();
    expect(mockCompanyFindByPk).not.toHaveBeenCalled();
  });

  it("quita fatura quando o valor pago cobre a fatura", async () => {
    const invoice = { id: 9, companyId: 5, value: 149.9, status: "open", update: jest.fn() };
    const company = { id: 5, dueDate: "2026-11-10", update: jest.fn(), reload: jest.fn() };
    mockInvoiceFindByPk.mockResolvedValue(invoice);
    mockCompanyFindByPk.mockResolvedValue(company);
    mockDetailCharge.mockResolvedValue({
      status: "CONCLUIDA",
      solicitacaoPagador: "#Fatura:9",
      valor: { original: "149.90" }
    });

    await webhook({ params: {}, body: { pix: [{ txid: "T2" }] } } as any, res());

    expect(invoice.update).toHaveBeenCalledWith({ status: "paid" }, expect.anything());
    expect(company.update).toHaveBeenCalled();
  });
});
