const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const axios = require('axios');

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    webPreferences: {
      // This line is crucial for connecting the renderer to the main process
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    }
  });

  win.loadFile('index.html');
};

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});


// --- Steam API Handlers ---

// Caches to avoid hitting Steam API rate limits
const steamIdCache = new Map();
const profileCache = new Map();

// Helper to resolve custom URLs (e.g., /id/gabelogannewell) to 64-bit Steam IDs
async function resolveVanityURL(apiKey, vanityUrl) {
  if (steamIdCache.has(vanityUrl)) return steamIdCache.get(vanityUrl);
  try {
    const response = await axios.get(`https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=${apiKey}&vanityurl=${vanityUrl}`);
    if (response.data.response.success === 1) {
      const steamId = response.data.response.steamid;
      steamIdCache.set(vanityUrl, steamId);
      return steamId;
    }
    return null;
  } catch (error) {
    console.error('Error resolving vanity URL:', error.message);
    return null;
  }
}

// IPC handler to get a user's public profile summary
// Replace the entire old function with this corrected version in main.js
ipcMain.handle('get-steam-profile', async (event, { apiKey, buyerIdentifier }) => {
  if (!apiKey) return { success: false, message: 'API Key is missing.' };
  if (profileCache.has(buyerIdentifier)) return profileCache.get(buyerIdentifier);

  let steamId = null;
  let vanityName = null;

  // --- START: CORRECTED PARSING LOGIC ---
  // Regex to find the unique part of a steam URL (custom ID or 64-bit ID)
  const profileMatch = buyerIdentifier.match(/steamcommunity\.com\/(?:id|profiles)\/([^/]+)/);

  if (profileMatch && profileMatch[1]) {
    const uniquePart = profileMatch[1];
    if (/^\d{17}$/.test(uniquePart)) {
      // It's a 64-bit ID from a .../profiles/ID URL
      steamId = uniquePart;
    } else {
      // It's a custom vanity URL from a .../id/VANITY URL
      vanityName = uniquePart;
    }
  } else if (/^\d{17}$/.test(buyerIdentifier)) {
    // The user entered just the 64-bit ID
    steamId = buyerIdentifier;
  } else {
    // Fallback for if the user entered just the vanity name
    vanityName = buyerIdentifier;
  }
  // --- END: CORRECTED PARSING LOGIC ---

  // If we have a vanity name, we must resolve it to a 64-bit ID first
  if (vanityName && !steamId) {
    steamId = await resolveVanityURL(apiKey, vanityName);
  }

  if (!steamId) {
    return { success: false, message: `Could not resolve a Steam ID for: ${buyerIdentifier}` };
  }

  try {
    const url = `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=${apiKey}&steamids=${steamId}`;
    const response = await axios.get(url);
    const players = response.data.response.players;
    if (players && players.length > 0) {
      const profile = players[0];
      // IMPORTANT: Cache the result using the original identifier the user provided
      profileCache.set(buyerIdentifier, { success: true, profile });
      return { success: true, profile };
    }
    return { success: false, message: 'Player not found.' };
  } catch (error) {
    console.error('Error fetching Steam profile:', error.message);
    return { success: false, message: 'API request failed.' };
  }
});

// IPC handler to get your friend list
ipcMain.handle('get-friend-list', async (event, { apiKey, mySteamId }) => {
  if (!apiKey || !mySteamId) return { success: false, message: 'API Key or your Steam ID is missing.' };
  try {
    const url = `https://api.steampowered.com/ISteamUser/GetFriendList/v1/?key=${apiKey}&steamid=${mySteamId}`;
    const response = await axios.get(url);
    if (response.data.friendslist) {
      return { success: true, friends: response.data.friendslist.friends };
    }
    return { success: false, message: 'Could not fetch friend list. Is your profile private?' };
  } catch (error) {
    console.error('Error fetching friend list:', error.message);
    return { success: false, message: 'API request failed.' };
  }
});