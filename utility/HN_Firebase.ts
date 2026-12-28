// import { firebase } from '@react-native-firebase/database';
import { initializeApp } from 'firebase/app';
import { getDatabase, ref, get, goOffline, goOnline, onValue } from 'firebase/database';
import { HN_API_ITEM_TYPE, HN_ITEM_TYPE } from './definitions';
import { withTimeout } from './withTimeout';

/**
 * fetch function is lower level function that fetches data from firebase database 
 * fetchItemsByIds function is higher level function that fetches multiple items by their ids (used by fetchItemsByIdsQuery)
 * fetchItemsByIdsQuery is a query function that is used by react-query to fetch multiple items by their ids
*/

const HN_Firebase_URL = 'https://hacker-news.firebaseio.com'; 
const HN_API_Version = 'v0';
const FETCH_TIMEOUT_MS = 10_000;

const firebaseConfig = {
  databaseURL: HN_Firebase_URL,
};
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);

let connected = false;
onValue(ref(db, '.info/connected'), snapshot => {
  connected = snapshot.val() === true;
});

/**
 * After a spell offline, Firebase can wait up to 5 minutes before trying again,
 * and it can't tell in React Native that the network is back. Try right away.
 */
export function reconnectIfDisconnected() {
  if (connected) return;
  goOffline(db);
  goOnline(db);
}

// firebase.initializeApp({
//   databaseURL: HN_Firebase_URL,
//   authDomain: 'hacker-news.firebaseio.com',
//   projectId: 'hacker-news',
//   appId: '1:0:web:0'
// });

// export const HackerNewsDatabaseRef = firebase
// .app()  
// .database(HN_Firebase_URL);

export async function fetch(itemType: HN_API_ITEM_TYPE, itemId?: string | number) {
  const refString = `${HN_API_Version}/${itemType}${itemId ? '/'+itemId : ''}`;
  // Offline, get() neither resolves nor rejects, so give up after a while.
  const snapshot = await withTimeout(get(ref(db, refString)), FETCH_TIMEOUT_MS);
  return snapshot.val();
}

export async function fetchItemsByIds(indexArray: string[] | number[], lastLoadedIndex?: number, threshold?: number): Promise<HN_ITEM_TYPE[]> {
  const startIndex = lastLoadedIndex && threshold ? lastLoadedIndex - threshold : 0;
  const endIndex = lastLoadedIndex || indexArray.length;
  const newStories: HN_ITEM_TYPE[] = await Promise.all(
    indexArray.slice(startIndex, endIndex).map(fetch.bind(null, 'item'))
  ) as HN_ITEM_TYPE[];
  return newStories;
}

export async function fetchItemsByIdsQuery(indexArray: string[] | number[], lastLoadedIndex?: number, threshold?: number){
  return fetchItemsByIds(indexArray, lastLoadedIndex, threshold);
}
