import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './Pages/App';
import KeepingReceipts from './Pages/Begin Year Tools/KeepingReceipts';
import KeepingReceiptsVote from './Pages/Begin Year Tools/KeepingReceiptsVote';
import reportWebVitals from './reportWebVitals';
import 'bootstrap/dist/css/bootstrap.min.css';

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);
root.render(
  <React.StrictMode>
    {['/begin-year-tools/keeping-receipts', '/begin-year-tools/post-draft-rankings-advanced'].includes(window.location.pathname)
      ? <KeepingReceipts />
      : window.location.pathname.startsWith('/vote/')
        ? <KeepingReceiptsVote />
        : <App />}
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
