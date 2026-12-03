import React, { useState, useEffect, useContext, useRef } from "react";

import * as Yup from "yup";
import { Formik, Form, Field } from "formik";
import { toast } from "react-toastify";
import { useHistory } from "react-router-dom";

import { makeStyles } from "../../styles/makeStyles";
import { green } from "@mui/material/colors";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import CircularProgress from "@mui/material/CircularProgress";

import { i18n } from "../../translate/i18n";

import api from "../../services/api";
import toastError from "../../errors/toastError";
import { FormControl, Grid, IconButton, MenuItem } from "@mui/material";
import Autocomplete from "@mui/material/Autocomplete";
import moment from "moment"
import { AuthContext } from "../../context/Auth/AuthContext";
import { filterAllowedWhatsapps } from "../../utils/allowedWhatsapps";
import { isArray, capitalize } from "lodash";
import DeleteOutline from "@mui/icons-material/DeleteOutlineOutlined";
import AttachFile from "@mui/icons-material/AttachFile";
import { head } from "lodash";
import ConfirmationModal from "../ConfirmationModal";
import MessageVariablesPicker from "../MessageVariablesPicker";
import ThemedDateTimePicker from "../ThemedDateTimePicker";

const useStyles = makeStyles(theme => ({
	root: {
		display: "flex",
		flexWrap: "wrap",
	},
	multFieldLine: {
		display: "flex",
		"& > *:not(:last-child)": {
			marginRight: theme.spacing(1),
		},
	},

	btnWrapper: {
		position: "relative",
	},

	buttonProgress: {
		color: green[500],
		position: "absolute",
		top: "50%",
		left: "50%",
		marginTop: -12,
		marginLeft: -12,
	},
	formControl: {
		margin: theme.spacing(1),
		minWidth: 120,
	},
}));

const ScheduleSchema = Yup.object().shape({
	body: Yup.string()
		.min(5, "Mensagem muito curta")
		.required("Obrigatório"),
	contactId: Yup.number()
		.typeError("Escolha um contato da lista")
		.required("Escolha um contato da lista"),
	sendAt: Yup.string().required("Obrigatório")
});

const ScheduleModal = ({ open, onClose, scheduleId, contactId, cleanContact, reload }) => {
	const classes = useStyles();
	const history = useHistory();
	const { user } = useContext(AuthContext);

	const initialState = {
		body: "",
		contactId: "",
		whatsappId: "",
		sendAt: moment().add(1, 'hour').format('YYYY-MM-DDTHH:mm'),
		sentAt: ""
	};

	const initialContact = {
		id: "",
		name: ""
	}

	const [schedule, setSchedule] = useState(initialState);
	const [currentContact, setCurrentContact] = useState(initialContact);
	const [contacts, setContacts] = useState([initialContact]);
	const [attachment, setAttachment] = useState(null);
	const attachmentFile = useRef(null);
	const [confirmationOpen, setConfirmationOpen] = useState(false);
	const [whatsapps, setWhatsapps] = useState([]);
	const messageInputRef = useRef();

	// Conexão sugerida para um agendamento novo: a padrão conectada que não
	// seja a de simulação (a simulação não entrega nada ao cliente).
	const suggestWhatsappId = (list) => {
		const real = list.filter((w) => w.provider !== "fake" && w.status === "CONNECTED");
		const chosen = real.find((w) => w.isDefault) || real[0];
		return chosen ? chosen.id : "";
	};

	useEffect(() => {
		if (contactId && contacts.length) {
			const contact = contacts.find(c => c.id === contactId);
			if (contact) {
				setCurrentContact(contact);
			}
		}
	}, [contactId, contacts]);

	useEffect(() => {
		const { companyId } = user;
		if (open) {
			try {
				(async () => {
					const { data: whatsList } = await api.get("/whatsapp/");
					// Fora o admin, só os números das filas do usuário.
					const connections = filterAllowedWhatsapps(Array.isArray(whatsList) ? whatsList : [], user);
					setWhatsapps(connections);
					if (!scheduleId) {
						const suggested = suggestWhatsappId(connections);
						setSchedule(prevState => ({ ...prevState, whatsappId: prevState.whatsappId || suggested }));
					}

					const { data: contactList } = await api.get('/contacts/list', { params: { companyId: companyId } });
					let customList = contactList.map((c) => ({ id: c.id, name: c.name }));
					if (isArray(customList)) {
						setContacts([{ id: "", name: "" }, ...customList]);
					}
					if (contactId) {
						setSchedule(prevState => {
							return { ...prevState, contactId }
						});
					}

					if (!scheduleId) return;

					const { data } = await api.get(`/schedules/${scheduleId}`);
					setSchedule(prevState => {
						return {
							...prevState,
							...data,
							whatsappId: data.whatsappId || "",
							sendAt: moment(data.sendAt).format('YYYY-MM-DDTHH:mm')
						};
					});
					setCurrentContact(data.contact);
				})()
			} catch (err) {
				toastError(err);
			}
		}
	}, [scheduleId, contactId, open, user]);

	const handleClose = () => {
		onClose();
		setAttachment(null);
		setSchedule(initialState);
	};

	const handleAttachmentFile = (e) => {
		const file = head(e.target.files);
		if (file) {
			setAttachment(file);
		}
	};

	const handleSaveSchedule = async values => {
		const scheduleData = { ...values, whatsappId: values.whatsappId || null, userId: user.id };
		try {
			if (scheduleId) {
				await api.put(`/schedules/${scheduleId}`, scheduleData);
				if (attachment != null) {
					const formData = new FormData();
					formData.append("file", attachment);
					await api.post(
						`/schedules/${scheduleId}/media-upload`,
						formData
					);
				}
			} else {
				const { data } = await api.post("/schedules", scheduleData);
				if (attachment != null) {
					const formData = new FormData();
					formData.append("file", attachment);
					await api.post(`/schedules/${data.id}/media-upload`, formData);
				}
			}
			toast.success(i18n.t("scheduleModal.success"));
			if (typeof reload == 'function') {
				reload();
			}
			if (contactId) {
				if (typeof cleanContact === 'function') {
					cleanContact();
					history.push('/schedules');
				}
			}
		} catch (err) {
			toastError(err);
		}
		setCurrentContact(initialContact);
		setSchedule(initialState);
		handleClose();
	};
	const handleClickMsgVar = async (msgVar, setValueFunc) => {
		const el = messageInputRef.current;
		const firstHalfText = el.value.substring(0, el.selectionStart);
		const secondHalfText = el.value.substring(el.selectionEnd);
		const newCursorPos = el.selectionStart + msgVar.length;

		setValueFunc("body", `${firstHalfText}${msgVar}${secondHalfText}`);

		await new Promise(r => setTimeout(r, 100));
		messageInputRef.current.setSelectionRange(newCursorPos, newCursorPos);
	};

	const deleteMedia = async () => {
		if (attachment) {
			setAttachment(null);
			attachmentFile.current.value = null;
		}

		if (schedule.mediaPath) {
			await api.delete(`/schedules/${schedule.id}/media-upload`);
			setSchedule((prev) => ({
				...prev,
				mediaPath: null,
			}));
			toast.success(i18n.t("scheduleModal.toasts.deleted"));
			if (typeof reload == "function") {
				console.log(reload);
				console.log("1");
				reload();
			}
		}
	};

	const isCompleted = schedule.status === "ENVIADA" || Boolean(schedule.sentAt);

	return (
        <div className={classes.root}>
            <ConfirmationModal
				title={i18n.t("scheduleModal.confirmationModal.deleteTitle")}
				open={confirmationOpen}
				onClose={() => setConfirmationOpen(false)}
				onConfirm={deleteMedia}
			>
				{i18n.t("scheduleModal.confirmationModal.deleteMessage")}
			</ConfirmationModal>
            <Dialog
				open={open}
				onClose={handleClose}
				maxWidth="xs"
				fullWidth
				scroll="paper"
			>
				<DialogTitle id="form-dialog-title">
					{isCompleted
						? "Agendamento Cumprido ✓"
						: schedule.status === "ERRO"
						? "Erro de Envio"
						: scheduleId
						? "Editar Agendamento"
						: "Novo Agendamento"}
				</DialogTitle>
				<div style={{ display: "none" }}>
					<input
						type="file"
						accept=".png,.jpg,.jpeg"
						ref={attachmentFile}
						onChange={(e) => handleAttachmentFile(e)}
					/>
				</div>
				<Formik
					initialValues={schedule}
					enableReinitialize={true}
					validationSchema={ScheduleSchema}
					onSubmit={(values, actions) => {
						if (isCompleted) {
							actions.setSubmitting(false);
							return;
						}
						setTimeout(() => {
							handleSaveSchedule(values);
							actions.setSubmitting(false);
						}, 400);
					}}
				>
					{({ touched, errors, isSubmitting, values, setFieldValue }) => (
						<Form>
							<DialogContent dividers>
								{isCompleted && (
									<div
										style={{
											marginBottom: 16,
											padding: "10px 14px",
											borderRadius: 10,
											backgroundColor: "rgba(16, 185, 129, 0.12)",
											border: "1px solid rgba(16, 185, 129, 0.3)",
											color: "#10b981",
											fontSize: "0.82rem",
											fontWeight: 600,
										}}
									>
										✓ Mensagem enviada em{" "}
										{schedule.sentAt
											? moment(schedule.sentAt).format("DD/MM/YYYY [às] HH:mm")
											: moment(schedule.sendAt).format("DD/MM/YYYY [às] HH:mm")}
										. Este registro é permanente e não pode ser alterado ou excluído.
									</div>
								)}
								<div className={classes.multFieldLine}>
									<FormControl
										variant="outlined"
										fullWidth
									>
										<Autocomplete
											fullWidth
											disabled={isCompleted}
											value={currentContact}
											options={contacts}
											onChange={(e, contact) => {
												const contactId = contact ? contact.id : '';
												// Mantém o que já foi digitado (o form reinicializa a partir do estado).
												setSchedule({ ...schedule, ...values, contactId });
												setCurrentContact(contact ? contact : initialContact);
											}}
											getOptionLabel={(option) => option.name}
											isOptionEqualToValue={(option, value) => {
												return value.id === option.id
											}}
											renderInput={(params) => (
												<TextField
													{...params}
													variant="outlined"
													placeholder="Contato"
													// Sem isto, contato digitado mas não escolhido na lista
													// barrava o envio sem aviso nenhum.
													error={touched.contactId && Boolean(errors.contactId)}
													helperText={touched.contactId && errors.contactId}
												/>
											)}
										/>
									</FormControl>
								</div>
								{whatsapps.length > 1 && (
									<>
										<br />
										<div className={classes.multFieldLine}>
											<Field
												as={TextField}
												select
												disabled={isCompleted}
												label="Enviar pela conexão"
												name="whatsappId"
												variant="outlined"
												fullWidth
												slotProps={{
													inputLabel: { shrink: true },
													select: { displayEmpty: true },
												}}
												helperText={
													values.whatsappId
														? "O agendamento sai por este número."
														: "Automático: usa a conexão do último atendimento do contato."
												}
											>
												{user.profile === "admin" && <MenuItem value="">Automático</MenuItem>}
												{whatsapps.map((w) => (
													<MenuItem key={w.id} value={w.id}>
														{w.name}
														{w.provider === "fake" ? " (simulação — não entrega ao cliente)" : ""}
														{w.status !== "CONNECTED" ? " — desconectada" : ""}
													</MenuItem>
												))}
											</Field>
										</div>
									</>
								)}
								<br />
								<div className={classes.multFieldLine}>
									<Field
										as={TextField}
										rows={9}
										multiline={true}
										disabled={isCompleted}
										label={i18n.t("scheduleModal.form.body")}
										name="body"
										inputRef={messageInputRef}
										error={touched.body && Boolean(errors.body)}
										helperText={touched.body && errors.body}
										variant="outlined"
										margin="dense"
										fullWidth
									/>
								</div>
								{!isCompleted && (
									<Grid>
										<MessageVariablesPicker
											disabled={isSubmitting}
											onClick={value => handleClickMsgVar(value, setFieldValue)}
										/>
									</Grid>
								)}
								<br />
								<div className={classes.multFieldLine}>
									<ThemedDateTimePicker
										disabled={isCompleted}
										label={i18n.t("scheduleModal.form.sendAt")}
										value={values.sendAt}
										onChange={(val) => setFieldValue("sendAt", val)}
										error={touched.sendAt && Boolean(errors.sendAt)}
										helperText={touched.sendAt && errors.sendAt}
										fullWidth
									/>
								</div>
								{(schedule.mediaPath || attachment) && (
									<Grid size={12}>
										<Button startIcon={<AttachFile />}>
											{attachment ? attachment.name : schedule.mediaName}
										</Button>
										{!isCompleted && (
											<IconButton
												onClick={() => setConfirmationOpen(true)}
												color="secondary"
											>
												<DeleteOutline color="secondary" />
											</IconButton>
										)}
									</Grid>
								)}
							</DialogContent>
							<DialogActions style={{ padding: "12px 20px", gap: 6 }}>
								{!attachment && !schedule.mediaPath && !isCompleted && (
									<Button
										color="primary"
										startIcon={<AttachFile fontSize="small" />}
										onClick={() => attachmentFile.current.click()}
										disabled={isSubmitting}
										variant="outlined"
										style={{ marginRight: "auto" }}
									>
										{i18n.t("quickMessages.buttons.attach")}
									</Button>
								)}
								<Button
									onClick={handleClose}
									disabled={isSubmitting}
									variant="outlined"
									style={{
										borderColor: "rgba(148, 163, 184, 0.35)",
										color: "inherit",
									}}
								>
									{isCompleted ? "Fechar" : i18n.t("scheduleModal.buttons.cancel")}
								</Button>
								{!isCompleted && (
									<Button
										type="submit"
										color="primary"
										disabled={isSubmitting}
										variant="contained"
										className={classes.btnWrapper}
									>
										{scheduleId
											? `${i18n.t("scheduleModal.buttons.okEdit")}`
											: `${i18n.t("scheduleModal.buttons.okAdd")}`}
										{isSubmitting && (
											<CircularProgress
												size={24}
												className={classes.buttonProgress}
											/>
										)}
									</Button>
								)}
							</DialogActions>
						</Form>
					)}
				</Formik>
			</Dialog>
        </div>
    );
};

export default ScheduleModal;
