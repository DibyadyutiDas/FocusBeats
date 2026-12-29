import React, { useState } from 'react';
import PhonographStack from './components/PhonographStack';
import TurntablePlayer from './components/TurntablePlayer';
import { DEFAULT_RECORD_INDEX, VINYL_RECORDS } from './data/records';

function App() {
  const [pickedIndex, setPickedIndex] = useState<number>(-1);
  const [loadedIndex, setLoadedIndex] = useState<number>(DEFAULT_RECORD_INDEX);

  const handlePickRecord = (index: number) => {
    setPickedIndex(index);
    if (index >= 0) {
      setLoadedIndex(index);
    }
  };

  return (
    <main className="studio-layout">
      <PhonographStack
        records={VINYL_RECORDS}
        pickedIndex={pickedIndex}
        onPickRecord={handlePickRecord}
      />
      <TurntablePlayer record={VINYL_RECORDS[loadedIndex]} />
    </main>
  );
}

export default App;
