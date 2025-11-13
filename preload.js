const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
    getSteamProfile: (apiKey, buyerIdentifier) => ipcRenderer.invoke('get-steam-profile', { apiKey, buyerIdentifier }),
    getFriendList: (apiKey, mySteamId) => ipcRenderer.invoke('get-friend-list', { apiKey, mySteamId })
});