const rules = {
	user: {
		static: [],
	},

	// Supervisor: gerencia só as próprias filas (ver backend helpers/UserProfiles.ts).
	supervisor: {
		static: [
			"tickets-manager:showall",
			"tickets-manager:supervise",
			"drawer-manager-items:view",
		],
	},

	admin: {
		static: [
			"dashboard:view",
			"drawer-admin-items:view",
			"tickets-manager:showall",
			"tickets-manager:supervise",
			"drawer-manager-items:view",
			"user-modal:editProfile",
			"user-modal:editQueues",
			"ticket-options:deleteTicket",
			"contacts-page:deleteContact",
			"connections-page:actionButtons",
			"connections-page:addConnection",
			"connections-page:editOrDeleteConnection"
		],
	},
};

export default rules;
