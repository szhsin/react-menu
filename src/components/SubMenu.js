import { useState, useRef, useContext, useEffect, useMemo, useImperativeHandle } from 'react';
import { createPortal } from 'react-dom';
import {
  useBEM,
  useCombinedRef,
  useMenuStateAndFocus,
  useItemEffect,
  useMouseOver
} from '../hooks';
import { MenuList } from './MenuList';
import {
  mergeProps,
  batchedUpdates,
  commonProps,
  roleNone,
  roleMenuitem,
  safeCall,
  menuClass,
  subMenuClass,
  menuItemClass,
  isMenuOpen,
  noScrollFocus,
  withHovering,
  SettingsContext,
  MenuListContext,
  MenuListItemContext,
  Keys,
  HoverActionTypes,
  FocusPositions
} from '../utils';

export const SubMenu = withHovering(
  'SubMenu',
  function SubMenu({
    'aria-label': ariaLabel,
    className,
    disabled,
    direction,
    label,
    openTrigger,
    onMenuChange,
    isHovering,
    instanceRef,
    itemRef,
    captureFocus: _1,
    repositionFlag: _2,
    itemProps = {},
    portal = false,
    ...restProps
  }) {
    const settings = useContext(SettingsContext);
    const { rootMenuRef, submenuOpenDelay, submenuCloseDelay } = settings;
    const { parentMenuRef, parentDir, overflow: parentOverflow } = useContext(MenuListContext);
    const { isParentOpen, submenuCtx, dispatch, updateItems } = useContext(MenuListItemContext);
    const isPortal = portal || parentOverflow !== 'visible';
    const [stateProps, toggleMenu, _openMenu] = useMenuStateAndFocus({ ...settings, onMenuChange });
    const [mouseOver, mouseOverStart, mouseOverEnd] = useMouseOver(isHovering);
    const { state } = stateProps;
    const isDisabled = !!disabled;
    const isOpen = isMenuOpen(state);
    const containerRef = useRef(null);
    const disabledRef = useRef(isDisabled);
    const [timerId] = useState({ v: 0 });

    const stopTimer = () => {
      submenuCtx.off();
      if (timerId.v) {
        clearTimeout(timerId.v);
        timerId.v = 0;
      }
    };

    const openMenu = (...args) => {
      stopTimer();
      setHover();
      !isDisabled && _openMenu(...args);
    };

    const setHover = () =>
      !isHovering && !isDisabled && dispatch(HoverActionTypes.SET, itemRef.current);

    const delayOpen = (delay) => {
      // The submenu might have been disabled after this delayed call was scheduled
      if (disabledRef.current) return;
      setHover();
      if (!openTrigger) timerId.v = setTimeout(() => batchedUpdates(openMenu), Math.max(delay, 0));
    };

    const onPointerMove = (e) => {
      if (isDisabled) return;
      e.stopPropagation();
      mouseOverStart();
      if (timerId.v || isOpen) return;
      submenuCtx.on(
        submenuCloseDelay,
        () => delayOpen(submenuOpenDelay - submenuCloseDelay),
        () => delayOpen(submenuOpenDelay)
      );
    };

    const onPointerLeave = () => {
      mouseOverEnd();
      stopTimer();
      if (!isOpen) dispatch(HoverActionTypes.UNSET, itemRef.current);
    };

    const onKeyDown = (e) => {
      if (!isHovering) return;

      switch (e.key) {
        case Keys.ENTER:
          e.preventDefault(); // eslint-disable-next-line no-fallthrough
        case Keys.SPACE:
        case Keys.RIGHT:
          openTrigger !== 'none' && openMenu(FocusPositions.FIRST);
      }
    };

    const onKeyDownOfRoot = (e) => {
      let handled = false;

      switch (e.key) {
        // LEFT key is bubbled up from submenu items
        case Keys.LEFT:
          if (isOpen) {
            itemRef.current.focus();
            toggleMenu(false);
            handled = true;
          }
          break;

        // prevent browser from scrolling page to the right
        case Keys.RIGHT:
          if (!isOpen) handled = true;
          break;
      }

      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    useItemEffect(isDisabled, itemRef, updateItems);
    useEffect(() => submenuCtx.toggle(isOpen), [submenuCtx, isOpen]);
    useEffect(
      () => () => {
        clearTimeout(timerId.v);
        submenuCtx.toggle(false);
      },
      [timerId, submenuCtx]
    );
    useEffect(() => {
      // Don't set focus when parent menu is closed, otherwise focus will be lost
      // and onBlur event will be fired with relatedTarget setting as null.
      if (isHovering && isParentOpen) {
        itemRef.current.focus();
      } else {
        toggleMenu(false);
      }
    }, [isHovering, isParentOpen, toggleMenu, itemRef]);
    useEffect(() => {
      disabledRef.current = isDisabled;
      if (!isDisabled) return;
      // Cancel a pending open which was scheduled before the submenu was disabled.
      // Only clear its own timer, as the one in submenuCtx is shared with sibling items
      // and a delayed call from it is skipped by checking disabledRef.
      clearTimeout(timerId.v);
      timerId.v = 0;
      // A disabled submenu cannot stay hovered; unsetting hover also closes it (effect above)
      if (isHovering) {
        // Keep focus within the menu if it is inside the submenu which is closing.
        // Focus being in the root menu is not enough to tell, as the item stays hovered
        // when focus moves to another element in the parent menu (e.g. an input in a
        // MenuHeader), and focus should not be pulled away from that element.
        // So focus also needs to be either
        // - inside this container, which has the item and a submenu rendered without portal, or
        // - outside the parent menu, where a submenu rendered via portal is.
        const parentMenu = parentMenuRef.current;
        const activeElt = document.activeElement;
        if (
          rootMenuRef.current.contains(activeElt) &&
          (containerRef.current.contains(activeElt) || !parentMenu.contains(activeElt))
        ) {
          parentMenu.focus(noScrollFocus);
        }
        dispatch(HoverActionTypes.UNSET, itemRef.current);
      }
    }, [isDisabled, isHovering, timerId, rootMenuRef, parentMenuRef, dispatch, itemRef]);

    useImperativeHandle(instanceRef, () => ({
      openMenu: (...args) => {
        isParentOpen && openMenu(...args);
      },
      closeMenu: () => {
        if (isOpen) {
          itemRef.current.focus();
          toggleMenu(false);
        }
      }
    }));

    const modifiers = useMemo(
      () => ({
        open: isOpen,
        hover: mouseOver || isHovering,
        disabled: isDisabled,
        submenu: true
      }),
      [isOpen, isHovering, isDisabled, mouseOver]
    );

    const { ref: externalItemRef, className: itemClassName, ...restItemProps } = itemProps;

    const mergedItemProps = mergeProps(
      {
        // For moving the cursor from a submenu back to its anchor item,
        // crossing over a non-item area in the parent menu.
        onPointerEnter: submenuCtx.off,

        onPointerMove,
        onPointerLeave,
        onKeyDown,
        onClick: () => openTrigger !== 'none' && openMenu()
      },
      restItemProps
    );

    const getMenuList = () => {
      const menuList = (
        <MenuList
          {...restProps}
          {...stateProps}
          ariaLabel={ariaLabel || (typeof label === 'string' ? label : 'Submenu')}
          anchorRef={itemRef}
          containerRef={isPortal ? rootMenuRef : containerRef}
          direction={
            direction || (parentDir === 'right' || parentDir === 'left' ? parentDir : 'right')
          }
          parentScrollingRef={isPortal && parentMenuRef}
          isDisabled={isDisabled}
        />
      );
      const container = rootMenuRef.current;
      return isPortal && container ? createPortal(menuList, container) : menuList;
    };

    return (
      <li
        className={useBEM({ block: menuClass, element: subMenuClass, className })}
        style={{ position: 'relative' }}
        role={roleNone}
        ref={containerRef}
        onKeyDown={onKeyDownOfRoot}
      >
        <div
          role={roleMenuitem}
          aria-haspopup
          aria-expanded={isOpen}
          {...commonProps(isDisabled, isHovering)}
          {...mergedItemProps}
          ref={useCombinedRef(externalItemRef, itemRef)}
          className={useBEM({
            block: menuClass,
            element: menuItemClass,
            modifiers,
            className: itemClassName
          })}
        >
          {useMemo(() => safeCall(label, modifiers), [label, modifiers])}
        </div>

        {state && getMenuList()}
      </li>
    );
  }
);
