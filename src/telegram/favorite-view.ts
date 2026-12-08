import { HTTP_STATUS } from "../lib/http.ts";
import {
  type readFavoriteViewAction,
  selectFavoriteView,
} from "../services/favorite-view.ts";
import {
  EMPTY_FAVORITE_KEYBOARD,
  FAVORITE_VIEW_ACTION,
  FAVORITE_VIEW_REFRESH_LIMIT,
} from "../services/favorites.constants.ts";
import {
  type CardPhoto,
  type MenuMessage,
  renderEmptyFavorites,
  renderFavoriteKeyboard,
  renderFavoritePhoto,
} from "../services/menu.ts";
import type { DeckId } from "../types/deck.ts";
import type {
  FavoriteViewSnapshot,
  SavedFavoriteAction,
} from "../types/favorite-card.ts";

const { OK, SERVICE_UNAVAILABLE } = HTTP_STATUS;
const { REMOVE, ACTIVATE } = FAVORITE_VIEW_ACTION;

type FavoriteViewAction = NonNullable<
  ReturnType<typeof readFavoriteViewAction>
>;
export interface FavoriteViewDependencies {
  readCardImage: (path: string) => Promise<Blob>;
  readFavoriteView: (
    userId: number,
    deckId: DeckId,
  ) => Promise<FavoriteViewSnapshot | null>;
  removeSavedFavorite: (
    request: SavedFavoriteAction,
  ) => Promise<boolean | null>;
  sendCardPhoto: (chatId: number, photo: CardPhoto) => Promise<void>;
  editCardPhoto: (
    chatId: number,
    messageId: number,
    photo: CardPhoto,
  ) => Promise<void>;
  editCachedCardPhoto: (
    chatId: number,
    messageId: number,
    fileId: string,
    replyMarkup: CardPhoto["replyMarkup"],
  ) => Promise<void>;
  editCardKeyboard: (
    chatId: number,
    messageId: number,
    replyMarkup: CardPhoto["replyMarkup"],
  ) => Promise<void>;
  sendMessage: (chatId: number, message: MenuMessage) => Promise<void>;
}

interface ViewRequest {
  userId: number;
  deckId: DeckId;
  updateId: number;
  messageId?: number;
  action?: FavoriteViewAction;
  photoFileId?: string;
}

export function createFavoriteViewHandler({
  readFavoriteView,
  removeSavedFavorite,
  readCardImage,
  sendCardPhoto,
  editCardPhoto,
  editCachedCardPhoto,
  editCardKeyboard,
  sendMessage,
}: FavoriteViewDependencies) {
  return async (
    { userId, deckId, updateId, messageId, action, photoFileId }: ViewRequest,
  ) => {
    if (action?.action === REMOVE) {
      const { cardId, saveOrder } = action;
      const result = await removeSavedFavorite({
        userId,
        deckId,
        cardId,
        saveOrder,
        updateId,
      })
        .catch(() => undefined);
      if (result === undefined) return SERVICE_UNAVAILABLE;
      if (result === null) return OK;
    }

    const readCurrentView = async () => {
      const current = await readFavoriteView(userId, deckId).catch(() =>
        undefined
      );
      if (current === undefined || current === null) return current;
      return { view: selectFavoriteView(current, action?.saveOrder) };
    };

    let snapshot = await readCurrentView();
    if (action?.action === ACTIVATE) {
      if (snapshot === undefined) return SERVICE_UNAVAILABLE;
      const view = snapshot?.view;
      const isSameEntry = view?.entry.saveOrder === action.saveOrder &&
        view.entry.cardId === action.cardId;
      const isCachedPhoto = photoFileId !== undefined &&
        messageId !== undefined;
      if (isSameEntry && isCachedPhoto) {
        await editCachedCardPhoto(
          userId,
          messageId,
          photoFileId,
          renderFavoriteKeyboard(deckId, view),
        );
      }
      return OK;
    }
    let loadedImage: { storagePath: string; file: Blob } | undefined;
    let isKeyboardCleared = messageId === undefined;
    for (let refresh = 0; refresh <= FAVORITE_VIEW_REFRESH_LIMIT; refresh++) {
      if (snapshot === undefined) return SERVICE_UNAVAILABLE;
      if (snapshot === null) return OK;
      const { view } = snapshot;
      const isEmptyAndReady = view === undefined && isKeyboardCleared;
      if (isEmptyAndReady) {
        await sendMessage(userId, renderEmptyFavorites());
        return OK;
      }

      const storagePath = view?.entry.storagePath;
      const image = loadedImage;
      const isCurrentImage = image !== undefined &&
        image.storagePath === storagePath;
      if (view !== undefined && isCurrentImage) {
        const { file } = image;
        const photo = renderFavoritePhoto(deckId, file, view);
        if (messageId === undefined) await sendCardPhoto(userId, photo);
        else await editCardPhoto(userId, messageId, photo);
        return OK;
      }

      if (refresh === FAVORITE_VIEW_REFRESH_LIMIT) break;
      if (storagePath !== undefined) {
        loadedImage = { storagePath, file: await readCardImage(storagePath) };
      } else if (messageId !== undefined) {
        await editCardKeyboard(userId, messageId, EMPTY_FAVORITE_KEYBOARD);
        isKeyboardCleared = true;
      }
      snapshot = await readCurrentView();
    }
    return SERVICE_UNAVAILABLE;
  };
}
