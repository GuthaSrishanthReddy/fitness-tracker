const { createSocketServer } = require("../backend/dist/createSocketServer");

module.exports = createSocketServer({
  path: "/api/socket/socket.io",
});
