const bcrypt = require("bcryptjs");
const password = "Alice#2026";

const hash = bcrypt.hashSync(password, 10);

console.log("Nouveau hash :", hash);
console.log("Vérification :", bcrypt.compareSync(password, hash));
