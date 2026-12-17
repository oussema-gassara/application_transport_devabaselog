const fs = require("fs");
const path = require("path");

module.exports = {
    flowFile: "flows.json",

    uiPort: process.env.PORT || 1880,

    https: {
        key: fs.readFileSync(path.join(__dirname, "certs", "server.key")),
        cert: fs.readFileSync(path.join(__dirname, "certs", "server.crt"))
    },

    requireHttps: true,

    adminAuth: {
        type: "credentials",
        users: [{
            username: "admin",
            password: "$2b$10$Tgdgy6/fz5l3LLjT21vfl.aq.kcl7KbbXVDlUqz10h2nkz2NY53Tq",
            permissions: "*"
        }]
    },

    credentialSecret: process.env.NODERED_CREDENTIAL_SECRET,

    functionExternalModules: true,

    editorTheme: {
        projects: {
            enabled: false
        }
    },

    logging: {
        console: {
            level: "info",
            metrics: false,
            audit: false
        }
    },

    telemetry: {
        enabled: false
    }
};

