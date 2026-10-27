import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { SenderPage } from './routes/SenderPage.js';
import { ReceiverPage } from './routes/ReceiverPage.js';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<SenderPage />} />
        <Route path="/join" element={<ReceiverPage />} />
      </Routes>
    </BrowserRouter>
  );
};
