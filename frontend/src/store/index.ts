import { configureStore, combineReducers } from '@reduxjs/toolkit'
import { persistStore, persistReducer } from 'redux-persist'
import storage from 'redux-persist/lib/storage'
import { useDispatch, useSelector } from 'react-redux'
import authReducer from './authSlice'
import tenantReducer from './tenantSlice'
import uiReducer from './uiSlice'

const persistConfig = {
  key: 'openpolyconf',
  storage,
  whitelist: ['auth', 'tenant'],
}

const rootReducer = combineReducers({
  auth: authReducer,
  tenant: tenantReducer,
  ui: uiReducer,
})

const persistedReducer = persistReducer(persistConfig, rootReducer)

export const store = configureStore({
  reducer: persistedReducer,
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({ serializableCheck: false }),
})

export const persistor = persistStore(store)

export type RootState = ReturnType<typeof store.getState>
export type AppDispatch = typeof store.dispatch
export const useAppDispatch = () => useDispatch<AppDispatch>()
export const useAppSelector = <T>(selector: (state: RootState) => T) => useSelector(selector)
