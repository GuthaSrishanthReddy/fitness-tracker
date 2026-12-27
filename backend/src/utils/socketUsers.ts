/**
 * Map to track which users are connected via Socket.IO
 * Structure: { userId: socketId }
 */
const connectedUsers = new Map<string, Set<string>>();

export const socketUsers = {
  /**
   * Add a user connection
   */
  addUser: (userId: string, socketId: string) => {
    const sockets = connectedUsers.get(userId) ?? new Set<string>();
    sockets.add(socketId);
    connectedUsers.set(userId, sockets);
  },

  /**
   * Remove a user connection
   */
  removeUser: (userId: string, socketId?: string) => {
    if (!socketId) {
      connectedUsers.delete(userId);
      return;
    }

    const sockets = connectedUsers.get(userId);
    if (!sockets) return;
    sockets.delete(socketId);
    if (sockets.size === 0) {
      connectedUsers.delete(userId);
    }
  },

  /**
   * Get socket ID for a user
   */
  getSocketId: (userId: string): string | undefined => {
    return connectedUsers.get(userId)?.values().next().value;
  },

  /**
   * Check if a user is online
   */
  isUserOnline: (userId: string): boolean => {
    return connectedUsers.has(userId);
  },

  /**
   * Get all connected users
   */
  getAllUsers: () => {
    return Array.from(connectedUsers.entries()).map(([userId, sockets]) => [
      userId,
      Array.from(sockets),
    ]) as Array<[string, string[]]>;
  },

  /**
   * Clear all connections
   */
  clearAll: () => {
    connectedUsers.clear();
  },
};
