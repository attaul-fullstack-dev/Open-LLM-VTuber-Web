/* eslint-disable no-shadow */
// import { StrictMode } from 'react';
import { Box, Flex, ChakraProvider, defaultSystem, IconButton } from "@chakra-ui/react";
import { useState, useEffect, useRef } from "react";
import { FiMenu, FiX } from "react-icons/fi";
import { miliTokens } from "./theme/design-tokens";
import { resolveComposerCollapsed } from "./utils/composer-visibility";
// import Canvas from './components/canvas/canvas'; // Likely unused now
import Sidebar from "./components/sidebar/sidebar";
import Footer from "./components/footer/footer";
import { AiStateProvider } from "./context/ai-state-context";
import { Live2DConfigProvider } from "./context/live2d-config-context";
import { SubtitleProvider } from "./context/subtitle-context";
import { BgUrlProvider } from "./context/bgurl-context";
import { layoutStyles } from "./layout";
import WebSocketHandler from "./services/websocket-handler";
import { CameraProvider } from "./context/camera-context";
import { ChatHistoryProvider } from "./context/chat-history-context";
import { CharacterConfigProvider } from "./context/character-config-context";
import { Toaster } from "./components/ui/toaster";
import { WsIncidentModal } from "./components/ui/ws-incident-modal";
import { VADProvider } from "./context/vad-context";
import { Live2D } from "./components/canvas/live2d";
import TitleBar from "./components/electron/title-bar";
import { InputSubtitle } from "./components/electron/input-subtitle";
import { ProactiveSpeakProvider } from "./context/proactive-speak-context";
import { ScreenCaptureProvider } from "./context/screen-capture-context";
import { GroupProvider } from "./context/group-context";
import { BrowserProvider } from "./context/browser-context";
// eslint-disable-next-line import/no-extraneous-dependencies, import/newline-after-import
import "@chatscope/chat-ui-kit-styles/dist/default/styles.min.css";
import Background from "./components/canvas/background";
import WebSocketStatus from "./components/canvas/ws-status";
import Subtitle from "./components/canvas/subtitle";
import ThinkingStatus from "./components/canvas/thinking-status";
import { ModeProvider, useMode } from "./context/mode-context";
import { AvatarActivityProvider } from "./context/avatar-activity-context";
import { LifeStateProvider } from "./context/life-state-context";
import { LifeStateWidget } from "./components/canvas/life-state-widget";

function AppContent(): JSX.Element {
  const [showSidebar, setShowSidebar] = useState(() => window.innerWidth >= 1024);
  const [isFooterCollapsed, setIsFooterCollapsed] = useState(false);
  // Mobile breakpoint mirrors layout.tsx (base < lg = 1024px). On mobile the
  // sidebar is a full-screen overlay; the composer must collapse under it.
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 1024);
  const { mode } = useMode();
  const isElectron = window.api !== undefined;
  const live2dContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleResize = () => {
      const vh = window.innerHeight * 0.01;
      document.documentElement.style.setProperty("--vh", `${vh}px`);
      setIsMobile(window.innerWidth < 1024);
    };
    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Overlay open => composer collapsed. Closing the overlay restores the
  // user's own collapsed state (never forces an expand). Pure derivation:
  // no extra state, no loop, draft text untouched (Footer stays mounted).
  const composerCollapsed = resolveComposerCollapsed(
    isFooterCollapsed,
    isMobile && showSidebar,
  );

    
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';
  document.documentElement.style.height = '100%';
  document.body.style.height = '100%';
  document.documentElement.style.position = 'fixed';
  document.body.style.position = 'fixed';
  document.documentElement.style.width = '100%';
  document.body.style.width = '100%';

  // Define base style properties shared across modes/breakpoints
  const live2dBaseStyle = {
    position: "absolute" as const,
    overflow: "hidden",
    pointerEvents: "auto" as const,
    backgroundColor: "transparent",
    transform: "translateZ(0)",
    backfaceVisibility: "hidden" as const,
  };

  // Define styles specifically for the "window" mode, using responsive syntax
  const getResponsiveLive2DWindowStyle = (sidebarVisible: boolean) => ({
    ...live2dBaseStyle,
    top: isElectron ? "30px" : "0px",
    height: `calc(100% - ${isElectron ? "30px" : "0px"})`,
    zIndex: 5, // Ensure it's layered correctly below UI but above background
    left: {
      base: "0px",
      lg: sidebarVisible ? "440px" : "24px",
    },
    width: {
      base: "100%",
      lg: `calc(100% - ${sidebarVisible ? "440px" : "24px"})`,
    },
  });

  // Define styles specifically for the "pet" mode
  const live2dPetStyle = {
    ...live2dBaseStyle,
    top: 0, // Override position for pet mode
    left: 0,
    width: "100vw", // Full viewport
    height: "100vh",
    zIndex: 15, // Higher zIndex for pet mode overlay
  };

  return (
    <>
      <Box
        ref={live2dContainerRef}
        // Apply styles conditionally based on mode
        // Use the function to get dynamic responsive styles for window mode
        {...(mode === "window"
          ? getResponsiveLive2DWindowStyle(showSidebar)
          : live2dPetStyle)}
      >
        <Live2D />
      </Box>

      {/* Conditional Rendering of Window UI */}
      {mode === "window" && (
        <>
          {isElectron && <TitleBar />}
          {/* Apply styles by spreading */}
          <Flex {...layoutStyles.appContainer}>
            {showSidebar && (
              <Box
                display={{ base: "block", lg: "none" }}
                position="fixed"
                inset="0"
                bg="blackAlpha.600"
                backdropFilter="blur(3px)"
                zIndex={25}
                onClick={() => setShowSidebar(false)}
              />
            )}
            <Box
              {...layoutStyles.sidebar}
              display={{ base: showSidebar ? "block" : "none", lg: "block" }}
              {...(!showSidebar && { width: "24px" })}
            >
              <Sidebar
                isCollapsed={!showSidebar}
                onToggle={() => setShowSidebar(!showSidebar)}
              />
            </Box>
            <Box {...layoutStyles.mainContent}>
              <Background />
              <IconButton
                aria-label={showSidebar ? "Close menu" : "Open menu"}
                display={{ base: "flex", lg: "none" }}
                position="absolute"
                top="14px"
                right="14px"
                zIndex={40}
                width="44px"
                height="44px"
                borderRadius="full"
                color={miliTokens.color.textSecondary}
                bg="rgba(10, 18, 32, 0.6)"
                backdropFilter={miliTokens.blur.card}
                border="1px solid"
                borderColor={miliTokens.color.border}
                _hover={{ color: miliTokens.color.textPrimary }}
                onClick={() => setShowSidebar(!showSidebar)}
              >
                {showSidebar ? <FiX /> : <FiMenu />}
              </IconButton>
              <Box position="absolute" top={{ base: "14px", lg: "20px" }} left={{ base: "14px", lg: "20px" }} zIndex={10} transform={{ base: "scale(.72)", lg: "none" }} transformOrigin="top left">
                <WebSocketStatus />
              </Box>
              {/* Optional floating Life State observability overlay (Stage 7).
                  Absolute overlay only: never affects chat layout or sizing. */}
              <LifeStateWidget belowMobileDrawer={isMobile && showSidebar} />
              <Box
                position="absolute"
                bottom={isFooterCollapsed
                  ? "39px"
                  : { base: "calc(74px + env(safe-area-inset-bottom, 0px))", lg: "86px" }}
                left="50%"
                transform="translateX(-50%)"
                zIndex={10}
                width={{ base: "calc(100% - 24px)", lg: "min(760px, 60%)" }}
              >
                <Subtitle />
                <ThinkingStatus />
              </Box>
              <Box
                {...layoutStyles.footer}
                // Keep the fixed mobile controls above the interactive
                // Live2D canvas so their touch events are never intercepted.
                zIndex={50}
                {...(composerCollapsed && layoutStyles.collapsedFooter)}
              >
                <Footer
                  isCollapsed={composerCollapsed}
                  onToggle={() => setIsFooterCollapsed(!isFooterCollapsed)}
                />
              </Box>
            </Box>
          </Flex>
        </>
      )}

      {/* Conditional Rendering of Pet Mode UI */}
      {mode === "pet" && <InputSubtitle />}
    </>
  );
}

function App(): JSX.Element {
  return (
    <ChakraProvider value={defaultSystem}>
      {/* ModeProvider needs to wrap AppContent to provide mode to getGlobalStyles */}
      <ModeProvider>
        <AppWithGlobalStyles />
      </ModeProvider>
    </ChakraProvider>
  );
}

// New component to access mode for global styles
function AppWithGlobalStyles(): JSX.Element {
  return (
    <>
      <CameraProvider>
        <ScreenCaptureProvider>
          <CharacterConfigProvider>
            <ChatHistoryProvider>
              <AiStateProvider>
                <AvatarActivityProvider>
                  <ProactiveSpeakProvider>
                    <Live2DConfigProvider>
                      <LifeStateProvider>
                        <SubtitleProvider>
                        <VADProvider>
                          <BgUrlProvider>
                            <GroupProvider>
                              <BrowserProvider>
                                <WebSocketHandler>
                                  <Toaster />
                                  <WsIncidentModal />
                                  <AppContent />
                                </WebSocketHandler>
                              </BrowserProvider>
                            </GroupProvider>
                          </BgUrlProvider>
                        </VADProvider>
                      </SubtitleProvider>
                      </LifeStateProvider>
                    </Live2DConfigProvider>
                  </ProactiveSpeakProvider>
                </AvatarActivityProvider>
              </AiStateProvider>
            </ChatHistoryProvider>
          </CharacterConfigProvider>
        </ScreenCaptureProvider>
      </CameraProvider>
    </>
  );
}

export default App;
