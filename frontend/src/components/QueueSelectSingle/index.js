import React, { useEffect, useState } from "react";
import { Field } from "formik";
import MenuItem from "@mui/material/MenuItem";
import FormControl from "@mui/material/FormControl";
import InputLabel from "@mui/material/InputLabel";
import Select from "@mui/material/Select";
import toastError from "../../errors/toastError";
import api from "../../services/api";
import { i18n } from "../../translate/i18n";

const QueueSelectSingle = () => {
    const [queues, setQueues] = useState([]);

    useEffect(() => {
        (async () => {
            try {
                const { data } = await api.get("/queue");
                setQueues(Array.isArray(data) ? data : []);
            } catch (err) {
                toastError(`QUEUESELECTSINGLE >>> ${err}`);
            }
        })();
    }, []);

    return (
        <FormControl variant="outlined" size="small" fullWidth>
            <InputLabel id="queue-selection-label">
                {i18n.t("queueSelect.inputLabel")}
            </InputLabel>
            <Field
                as={Select}
                label={i18n.t("queueSelect.inputLabel")}
                name="queueId"
                labelId="queue-selection-label"
                id="queue-selection"
                fullWidth
            >
                {queues.map(queue => (
                    <MenuItem key={queue.id} value={queue.id}>
                        <span
                            style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                            }}
                        >
                            <span
                                style={{
                                    width: 10,
                                    height: 10,
                                    borderRadius: "50%",
                                    backgroundColor: queue.color || "#10b981",
                                    display: "inline-block",
                                }}
                            />
                            <span>{queue.name}</span>
                        </span>
                    </MenuItem>
                ))}
            </Field>
        </FormControl>
    );
};

export default QueueSelectSingle;
