
import React, { useCallback } from 'react';
import PropTypes from 'prop-types';
import Popover from '@mui/material/Popover';
import Divider from '@mui/material/Divider';
import { IconButton } from '@mui/material'
import { CgClose } from 'react-icons/cg'
import useWindowEvent from '../hooks/useWindowEvent';

const PAPER_PROPS = {
  sx: {
    // TRICKY - the doubled class makes these win over the default styles, whichever order the style sheets load in
    '&&': {
      padding: '0.75em',
      maxWidth: '460px', // as the lexicon popup on the scripture cards
    },
  },
}

const PopoverComponent = ({
  popoverVisibility,
  title,
  bodyText,
  positionCoord,
  onClosePopover,
}) => {
  const onEscapeKeyPressed = useCallback((e) => {
    if (e.key === 'Escape' || e.keyCode === 27) {
      onClosePopover();
    }
  },[onClosePopover]);

  useWindowEvent('keydown', onEscapeKeyPressed)

  return (
    <div>
      <Popover
        PaperProps={PAPER_PROPS}
        open={popoverVisibility}
        anchorEl={positionCoord}
        anchorOrigin={{ horizontal: 'left', vertical: 'bottom' }}
        transformOrigin={{ horizontal: 'left', vertical: 'top' }}
        onClose={onClosePopover}
      >
        {/* without a title, the close button is beside the first line of the text */}
        <div style={title ? { display: 'flex', alignItems: 'top', padding: 0 } : { float: 'right' }}>
          <span style={{
            fontSize: '1.2em', fontWeight: 'bold', marginBottom: 10, marginTop: 0, paddingTop: 0,
          }}>
            {title}
          </span>
          <IconButton
            key='lexicon-close-button'
            onClick={onClosePopover}
            title={'Close Lexicon'}
            aria-label={'Close Lexicon'}
            style={{
              paddingTop: '0px',
              cursor: 'pointer',
              alignItems: 'top',
              marginLeft: 'auto', marginRight: 5,
            }}
          >
            <CgClose id='lexicon-close-icon' color='black' />
          </IconButton>
        </div>
        {title && <Divider />}
        <span style={{ padding: '10px 0 15px 0' }}>
          {bodyText}
        </span>
      </Popover>
    </div>
  );
}

PopoverComponent.propTypes = {
  popoverVisibility: PropTypes.any,
  title: PropTypes.any,
  bodyText: PropTypes.any,
  positionCoord: PropTypes.any,
  onClosePopover: PropTypes.func,
};

export default PopoverComponent;
