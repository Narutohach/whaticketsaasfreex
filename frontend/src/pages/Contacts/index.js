import React, { useState, useEffect, useReducer, useContext, useRef } from "react";

import { toast } from "react-toastify";
import { useHistory } from "react-router-dom";
import { Tooltip } from "@mui/material";
import { makeStyles } from "../../styles/makeStyles";
import Checkbox from '@mui/material/Checkbox';
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Paper from "@mui/material/Paper";
import Button from "@mui/material/Button";
import Avatar from "@mui/material/Avatar";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import SearchIcon from "@mui/icons-material/Search";
import TextField from "@mui/material/TextField";
import InputAdornment from "@mui/material/InputAdornment";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import IconButton from "@mui/material/IconButton";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlineOutlined";
import EditIcon from "@mui/icons-material/Edit";
import api from "../../services/api";
import TableRowSkeleton from "../../components/TableRowSkeleton";
import ContactModal from "../../components/ContactModal";
import ConfirmationModal from "../../components/ConfirmationModal/";
import ContactDeleteDialog from "../../components/ContactDeleteDialog";
import CancelIcon from "@mui/icons-material/Cancel";
import { i18n } from "../../translate/i18n";
import MainHeader from "../../components/MainHeader";
import Title from "../../components/Title";
import MainHeaderButtonsWrapper from "../../components/MainHeaderButtonsWrapper";
import MainContainer from "../../components/MainContainer";
import toastError from "../../errors/toastError";
import { AuthContext } from "../../context/Auth/AuthContext";
import { Can } from "../../components/Can";
import NewTicketModal from "../../components/NewTicketModal";
import { SocketContext } from "../../context/Socket/SocketContext";
import { generateColor } from "../../helpers/colorGenerator";
import { getInitials } from "../../helpers/getInitials";
import {CSVLink} from "react-csv";

import {
    ArrowDropDown,
    Backup,
    CloudDownload,
    ContactPhone,
} from "@mui/icons-material";
import { Menu, MenuItem } from "@mui/material";
import { formatPhone, formatContactNumber } from "../../utils/formatPhone";

const reducer = (state, action) => {
  if (action.type === "LOAD_CONTACTS") {
    const contacts = action.payload;
    const newContacts = [];

    contacts.forEach((contact) => {
      const contactIndex = state.findIndex((c) => c.id === contact.id);
      if (contactIndex !== -1) {
        state[contactIndex] = contact;
      } else {
        newContacts.push(contact);
      }
    });

    return [...state, ...newContacts];
  }

  if (action.type === "UPDATE_CONTACTS") {
    const contact = action.payload;
    const contactIndex = state.findIndex((c) => c.id === contact.id);

    if (contactIndex !== -1) {
      state[contactIndex] = contact;
      return [...state];
    } else {
      return [contact, ...state];
    }
  }

  if (action.type === "DELETE_CONTACT") {
    const contactId = action.payload;

    const contactIndex = state.findIndex((c) => c.id === contactId);
    if (contactIndex !== -1) {
      state.splice(contactIndex, 1);
    }
    return [...state];
  }

  if (action.type === "RESET") {
    return [];
  }
};

const useStyles = makeStyles((theme) => ({
  mainPaper: {
    flex: 1,
    padding: 0,
    borderRadius: 16,
    overflowY: "auto",
    backgroundColor: theme.palette.mode === "dark" ? "#0f172a" : "#ffffff",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)"}`,
    ...theme.scrollbarStyles,
  },
  secondaryBtn: {
    height: 38,
    padding: "0 14px",
    borderRadius: 10,
    fontSize: "0.82rem",
    fontWeight: 600,
    color: theme.palette.mode === "dark" ? "#e2e8f0" : "#334155",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.05)" : "#f1f5f9",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(15, 23, 42, 0.1)"}`,
    boxShadow: "none",
    "&:hover": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.1)" : "#e2e8f0",
      boxShadow: "none",
    },
  },
  dangerBtn: {
    height: 38,
    padding: "0 14px",
    borderRadius: 10,
    fontSize: "0.82rem",
    fontWeight: 600,
    color: theme.palette.mode === "dark" ? "#f87171" : "#dc2626",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(239, 68, 68, 0.14)" : "rgba(239, 68, 68, 0.08)",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(248, 113, 113, 0.3)" : "rgba(239, 68, 68, 0.25)"}`,
    boxShadow: "none",
    "&:hover": {
      backgroundColor: "#ef4444",
      color: "#ffffff",
      boxShadow: "0 4px 12px rgba(239, 68, 68, 0.25)",
    },
  },
  primaryBtn: {
    height: 38,
    padding: "0 16px",
    borderRadius: 10,
    fontSize: "0.82rem",
    fontWeight: 600,
  },
  contactCell: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 10,
    fontSize: "0.85rem",
    fontWeight: 700,
  },
  contactName: {
    fontWeight: 600,
    fontSize: "0.88rem",
    color: theme.palette.mode === "dark" ? "#f8fafc" : "#0f172a",
  },
  numberBadge: {
    display: "inline-flex",
    alignItems: "center",
    padding: "3px 10px",
    borderRadius: 8,
    fontSize: "0.8rem",
    fontWeight: 500,
    fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "#f8fafc",
    color: theme.palette.mode === "dark" ? "#cbd5e1" : "#334155",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.06)" : "#e2e8f0"}`,
  },
  mutedText: {
    color: theme.palette.mode === "dark" ? "#64748b" : "#94a3b8",
    fontSize: "0.82rem",
  },
  statusBadgeActive: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "3px 10px",
    borderRadius: 999,
    fontSize: "0.73rem",
    fontWeight: 600,
    backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.14)" : "rgba(16, 185, 129, 0.1)",
    color: theme.palette.mode === "dark" ? "#34d399" : "#059669",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(52, 211, 153, 0.25)" : "rgba(16, 185, 129, 0.2)"}`,
  },
  statusBadgeInactive: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "3px 10px",
    borderRadius: 999,
    fontSize: "0.73rem",
    fontWeight: 600,
    backgroundColor: theme.palette.mode === "dark" ? "rgba(239, 68, 68, 0.14)" : "rgba(239, 68, 68, 0.1)",
    color: theme.palette.mode === "dark" ? "#f87171" : "#dc2626",
    border: `1px solid ${theme.palette.mode === "dark" ? "rgba(248, 113, 113, 0.25)" : "rgba(239, 68, 68, 0.2)"}`,
  },
  actionBtnWhatsApp: {
    width: 32,
    height: 32,
    borderRadius: 8,
    margin: "0 2px",
    color: theme.palette.mode === "dark" ? "#34d399" : "#059669",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(16, 185, 129, 0.12)" : "rgba(16, 185, 129, 0.08)",
    "&:hover": {
      backgroundColor: "#10b981",
      color: "#ffffff",
    },
  },
  actionBtnEdit: {
    width: 32,
    height: 32,
    borderRadius: 8,
    margin: "0 2px",
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.04)",
    "&:hover": {
      backgroundColor: theme.palette.mode === "dark" ? "rgba(56, 189, 248, 0.16)" : "rgba(2, 132, 199, 0.1)",
      color: "#38bdf8",
    },
  },
  actionBtnDelete: {
    width: 32,
    height: 32,
    borderRadius: 8,
    margin: "0 2px",
    color: theme.palette.mode === "dark" ? "#94a3b8" : "#64748b",
    backgroundColor: theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(15, 23, 42, 0.04)",
    "&:hover": {
      backgroundColor: "rgba(239, 68, 68, 0.15)",
      color: "#ef4444",
    },
  },
}));

const Contacts = () => {
  const classes = useStyles();
  const history = useHistory();

  const { user } = useContext(AuthContext);

  const [loading, setLoading] = useState(false);
  const [pageNumber, setPageNumber] = useState(1);
  const [searchParam, setSearchParam] = useState("");
  const [contacts, dispatch] = useReducer(reducer, []);
  const [selectedContactId, setSelectedContactId] = useState(null);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);
  const [contactTicket, setContactTicket] = useState({});
  const [deletingContact, setDeletingContact] = useState(null);
  // Exclusão (um ou vários): aviso com quantas conversas serão apagadas.
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [selectAll, setSelectAll] = useState(false); // Estado para controlar se todos os checkboxes estão marcados
  const [selectedContacts, setSelectedContacts] = useState([]);
  const [importExportAnchorEl, setImportExportAnchorEl] = useState(null);
  const fileUploadRef = useRef(null);

  
  useEffect(() => {
    if (selectAll) {
        setSelectedContacts(contacts.map((contact) => contact.id));
    } else {
        setSelectedContacts([]);
    }
}, [contacts, selectAll]);

const handleSelectAll = () => {
    setSelectAll(!selectAll); // Alterna o estado de selectAll
};


const handleCheckboxChange = (contactId) => {
  setSelectedContacts((prevSelected) => {
      if (prevSelected.includes(contactId)) {
          return prevSelected.filter((id) => id !== contactId);
      } else {
          return [...prevSelected, contactId];
      }
  });
};

  const socketManager = useContext(SocketContext);

  useEffect(() => {
    dispatch({ type: "RESET" });
    setPageNumber(1);
  }, [searchParam]);

  useEffect(() => {
    setLoading(true);
    const delayDebounceFn = setTimeout(() => {
      const fetchContacts = async () => {
        try {
          const { data } = await api.get("/contacts/", {
            params: { searchParam, pageNumber },
          });
          dispatch({ type: "LOAD_CONTACTS", payload: data.contacts });
          setHasMore(data.hasMore);
          setLoading(false);
        } catch (err) {
          toastError(err);
        }
      };
      fetchContacts();
    }, 500);
    return () => clearTimeout(delayDebounceFn);
  }, [searchParam, pageNumber]);

  useEffect(() => {
    const companyId = localStorage.getItem("companyId");
    const socket = socketManager.getSocket(companyId);

    socket.on(`company-${companyId}-contact`, (data) => {
      if (data.action === "update" || data.action === "create") {
        dispatch({ type: "UPDATE_CONTACTS", payload: data.contact });
      }

      if (data.action === "delete") {
        dispatch({ type: "DELETE_CONTACT", payload: +data.contactId });
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [ socketManager]);

  const handleSearch = (event) => {
    setSearchParam(event.target.value.toLowerCase());
  };

  const handleOpenContactModal = () => {
    setSelectedContactId(null);
    setContactModalOpen(true);
  };

  const handleCloseContactModal = () => {
    setSelectedContactId(null);
    setContactModalOpen(false);
  };

  // const handleSaveTicket = async contactId => {
  // 	if (!contactId) return;
  // 	setLoading(true);
  // 	try {
  // 		const { data: ticket } = await api.post("/tickets", {
  // 			contactId: contactId,
  // 			userId: user?.id,
  // 			status: "open",
  // 		});
  // 		history.push(`/tickets/${ticket.id}`);
  // 	} catch (err) {
  // 		toastError(err);
  // 	}
  // 	setLoading(false);
  // };

  const handleCloseOrOpenTicket = (ticket) => {
    setNewTicketModalOpen(false);
    if (ticket !== undefined && ticket.uuid !== undefined) {
      history.push(`/tickets/${ticket.uuid}`);
    }
  };

  const hadleEditContact = (contactId) => {
    setSelectedContactId(contactId);
    setContactModalOpen(true);
  };

  const handleDeleteContact = async (contactId) => {
    try {
      await api.delete(`/contacts/${contactId}`);
      toast.success(i18n.t("contacts.toasts.deleted"));
    } catch (err) {
      toastError(err);
    }
    setDeletingContact(null);
    setSearchParam("");
    setPageNumber(1);
  };

  
  const handleDeleteSelectedContacts = async () => {
    try {
        await api.delete("/contacts", { data: { contactIds: selectedContacts } });
        toast.success(i18n.t("contacts.toasts.deleted"));
        setSelectedContacts([]);
        setSelectAll(false);

        setSearchParam("");
        setPageNumber(1);
    } catch (err) {
        toastError(err);
    }
};

  
  const handleimportContact = async () => {
    try {
      if (!!fileUploadRef.current.files[0]) {
        const formData = new FormData();
        formData.append("file", fileUploadRef.current.files[0]);
        await api.request({
          url: `/contacts/upload`,
          method: "POST",
          data: formData,
        });
      } else {
        const { data } = await api.post("/contacts/import");
        toast.success(
          `Agenda de "${data?.whatsapp || "WhatsApp"}": ${data?.created || 0} contato(s) novo(s), ${data?.updated || 0} atualizado(s), ${data?.resolved || 0} número(s) oculto(s) descoberto(s).`
        );
        await new Promise((r) => setTimeout(r, 1500));
      }
      history.go(0);
    } catch (err) {
      toastError(err);
    }
  };
  
function getDateLastMessage(contact) {
    if (!contact) return null;
    if (!contact.tickets) return null;

    if (contact.tickets.length > 0) {
        const date = new Date(contact.tickets[contact.tickets.length - 1].updatedAt);

        const day = date.getDate() > 9 ? date.getDate() : `0${date.getDate()}`;
        const month = (date.getMonth() + 1) > 9 ? (date.getMonth() + 1) : `0${date.getMonth() + 1}`;
        const year = date.getFullYear().toString().slice(-2);

        const hours = date.getHours() > 9 ? date.getHours() : `0${date.getHours()}`;
        const minutes = date.getMinutes() > 9 ? date.getMinutes() : `0${date.getMinutes()}`;

        return `${day}/${month}/${year} ${hours}:${minutes}`;
    }

    return null;
}

  const loadMore = () => {
    setPageNumber((prevState) => prevState + 1);
  };

  const handleScroll = (e) => {
    if (!hasMore || loading) return;
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - (scrollTop + 100) < clientHeight) {
      loadMore();
    }
  };

  return (
    <MainContainer className={classes.mainContainer}>
      <NewTicketModal
        modalOpen={newTicketModalOpen}
        initialContact={contactTicket}
        onClose={(ticket) => {
          handleCloseOrOpenTicket(ticket);
        }}
      />
      <ContactModal
        open={contactModalOpen}
        onClose={handleCloseContactModal}
        aria-labelledby="form-dialog-title"
        contactId={selectedContactId}
      ></ContactModal>
      <ContactDeleteDialog
        open={Boolean(deleteTarget)}
        contactIds={deleteTarget?.ids || []}
        label={deleteTarget?.label}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget?.bulk) {
            await handleDeleteSelectedContacts();
          } else if (deleteTarget) {
            await handleDeleteContact(deleteTarget.ids[0]);
          }
          setDeleteTarget(null);
        }}
      />
      <ConfirmationModal
        title={
          deletingContact
            ? `${i18n.t("contacts.confirmationModal.deleteTitle")} ${
                deletingContact.name
              }?`
            : `${i18n.t("contacts.confirmationModal.importTitlte")}`
        }
        open={confirmOpen}
        onClose={setConfirmOpen}
        onConfirm={(e) =>
          deletingContact
            ? handleDeleteContact(deletingContact.id)
            : handleimportContact()
        }
      >
        {deletingContact
          ? `${i18n.t("contacts.confirmationModal.deleteMessage")}`
          : `${i18n.t("contacts.confirmationModal.importMessage")}`}
      </ConfirmationModal>
      <MainHeader>
        <Title>
          {i18n.t("contacts.title")} {contacts.length > 0 ? `(${contacts.length})` : ""}
        </Title>
        <MainHeaderButtonsWrapper>
          <TextField
            placeholder={i18n.t("contacts.searchPlaceholder")}
            type="search"
            size="small"
            value={searchParam}
            onChange={handleSearch}
            sx={{
              minWidth: 240,
              "& .MuiOutlinedInput-root": {
                borderRadius: "10px",
                height: 38,
                backgroundColor: (theme) =>
                  theme.palette.mode === "dark" ? "rgba(255, 255, 255, 0.04)" : "#ffffff",
              },
            }}
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon style={{ color: "#94a3b8", fontSize: 20 }} />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Button
            className={classes.secondaryBtn}
            onClick={handleSelectAll}
          >
            {selectAll ? "Desmarcar Todos" : "Marcar Todos"}
          </Button>

          <Can
            role={user.profile}
            perform="contacts-page:deleteContact"
            yes={() => (
              <Button
                className={classes.dangerBtn}
                onClick={() => {
                  if (!selectedContacts.length) {
                    toast.info("Marque os contatos que deseja excluir.");
                    return;
                  }
                  setDeleteTarget({ ids: [...selectedContacts], label: null, bulk: true });
                }}
              >
                {selectAll
                  ? "Excluir Todos"
                  : selectedContacts.length > 0
                  ? `Excluir (${selectedContacts.length})`
                  : "Excluir"}
              </Button>
            )}
          />

          <>
            <Button
              className={classes.secondaryBtn}
              onClick={(event) => setImportExportAnchorEl(event.currentTarget)}
            >
              Importar / Exportar
              <ArrowDropDown style={{ marginLeft: 4, marginRight: -4 }} />
            </Button>
            <Menu
              anchorEl={importExportAnchorEl}
              open={Boolean(importExportAnchorEl)}
              onClose={() => setImportExportAnchorEl(null)}
            >
              <MenuItem
                onClick={() => {
                  setConfirmOpen(true);
                  setImportExportAnchorEl(null);
                }}
              >
                <ContactPhone
                  fontSize="small"
                  color="primary"
                  style={{ marginRight: 10 }}
                />
                {i18n.t("contacts.buttons.import")}
              </MenuItem>
              <MenuItem
                onClick={() => {
                  fileUploadRef.current.value = null;
                  fileUploadRef.current.click();
                  setImportExportAnchorEl(null);
                }}
              >
                <Backup
                  fontSize="small"
                  color="primary"
                  style={{ marginRight: 10 }}
                />
                {i18n.t("contacts.buttons.importSheet")}
              </MenuItem>
              <MenuItem>
                <CSVLink
                  style={{
                    textDecoration: "none",
                    color: "inherit",
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                  }}
                  separator=";"
                  filename={"whaticket.csv"}
                  data={contacts.map((contact) => ({
                    name: contact.name,
                    number: contact.number,
                    email: contact.email,
                  }))}
                >
                  <CloudDownload
                    fontSize="small"
                    color="primary"
                    style={{ marginRight: 10 }}
                  />
                  Exportar Excel
                </CSVLink>
              </MenuItem>
            </Menu>
          </>

          <Button
            variant="contained"
            color="primary"
            className={classes.primaryBtn}
            onClick={handleOpenContactModal}
          >
            {i18n.t("contacts.buttons.add")}
          </Button>
        </MainHeaderButtonsWrapper>
      </MainHeader>
      <Paper
        className={classes.mainPaper}
        elevation={0}
        onScroll={handleScroll}
      >
        <input
          style={{ display: "none" }}
          id="upload"
          name="file"
          type="file"
          accept=".xls,.xlsx"
          onChange={() => {
            setConfirmOpen(true);
          }}
          ref={fileUploadRef}
        />
        <Table size="medium">
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox" align="center">
                <Checkbox
                  size="small"
                  color="primary"
                  checked={contacts.length > 0 && selectedContacts.length === contacts.length}
                  indeterminate={selectedContacts.length > 0 && selectedContacts.length < contacts.length}
                  onChange={handleSelectAll}
                />
              </TableCell>
              <TableCell>{i18n.t("contacts.table.name")}</TableCell>
              <TableCell align="center">
                {i18n.t("contacts.table.whatsapp")}
              </TableCell>
              <TableCell align="center">
                {i18n.t("contacts.table.email")}
              </TableCell>
              <TableCell align="center">Última Interação</TableCell>
              <TableCell align="center">Status</TableCell>
              <TableCell align="center">
                {i18n.t("contacts.table.actions")}
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <>
              {contacts.map((contact) => (
                <TableRow
                  key={contact.id}
                  hover
                  selected={selectedContacts.includes(contact.id)}
                >
                  <TableCell padding="checkbox" align="center">
                    <Checkbox
                      size="small"
                      color="primary"
                      checked={selectedContacts.includes(contact.id)}
                      onChange={() => handleCheckboxChange(contact.id)}
                    />
                  </TableCell>
                  <TableCell>
                    <div className={classes.contactCell}>
                      <Avatar
                        className={classes.avatar}
                        style={{
                          backgroundColor: generateColor(contact?.number),
                        }}
                        src={contact.profilePicUrl}
                      >
                        {getInitials(contact?.name || "")}
                      </Avatar>
                      <span className={classes.contactName}>{contact.name}</span>
                    </div>
                  </TableCell>
                  <TableCell align="center">
                    <span className={classes.numberBadge}>{formatContactNumber(contact)}</span>
                  </TableCell>
                  <TableCell align="center">
                    {contact.email ? (
                      contact.email
                    ) : (
                      <span className={classes.mutedText}>—</span>
                    )}
                  </TableCell>
                  <TableCell align="center">
                    {getDateLastMessage(contact) ? (
                      getDateLastMessage(contact)
                    ) : (
                      <span className={classes.mutedText}>—</span>
                    )}
                  </TableCell>
                  <TableCell align="center">
                    {contact.active ? (
                      <span className={classes.statusBadgeActive}>
                        <CheckCircleIcon style={{ fontSize: 14 }} />
                        Ativo
                      </span>
                    ) : (
                      <span className={classes.statusBadgeInactive}>
                        <CancelIcon style={{ fontSize: 14 }} />
                        Inativo
                      </span>
                    )}
                  </TableCell>
                  <TableCell align="center">
                    <Tooltip title="Iniciar conversa">
                      <IconButton
                        size="small"
                        className={classes.actionBtnWhatsApp}
                        onClick={() => {
                          setContactTicket(contact);
                          setNewTicketModalOpen(true);
                        }}
                      >
                        <WhatsAppIcon style={{ fontSize: 17 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Editar contato">
                      <IconButton
                        size="small"
                        className={classes.actionBtnEdit}
                        onClick={() => hadleEditContact(contact.id)}
                      >
                        <EditIcon style={{ fontSize: 17 }} />
                      </IconButton>
                    </Tooltip>
                    <Can
                      role={user.profile}
                      perform="contacts-page:deleteContact"
                      yes={() => (
                        <Tooltip title="Excluir contato">
                          <IconButton
                            size="small"
                            className={classes.actionBtnDelete}
                            onClick={() => {
                              setDeleteTarget({ ids: [contact.id], label: contact.name, bulk: false });
                            }}
                          >
                            <DeleteOutlineIcon style={{ fontSize: 17 }} />
                          </IconButton>
                        </Tooltip>
                      )}
                    />
                  </TableCell>
                </TableRow>
              ))}
              {loading && <TableRowSkeleton avatar columns={3} />}
            </>
          </TableBody>
        </Table>
      </Paper>
    </MainContainer>
  );
};

export default Contacts;
