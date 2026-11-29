import React, { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Navbar, Container, Nav, Offcanvas, Button, NavDropdown } from 'react-bootstrap';
import LeagueData from '../Interfaces/LeagueData';

interface NavbarProps {
  data: LeagueData[];
}

const WebsiteNavBar: React.FC<NavbarProps> = ({ data }) => {
  const [showSidebar, setShowSidebar] = useState(false);
  const [sidebarView, setSidebarView] = useState<'main' | 'seasons' | 'trolls' | 'begin-year-tools'>('main'); // Tracks the sidebar view
  const closeDropdownTimeout = useRef<NodeJS.Timeout | null>(null);
  const [isDropdownOpen, setDropdownOpen] = useState(false);
  const [isTrollsDropdownOpen, setTrollsDropdownOpen] = useState(false);
  const [isBeginYearToolsDropdownOpen, setBeginYearToolsDropdownOpen] = useState(false);

  const handleShowSidebar = () => setShowSidebar(true);
  const handleCloseSidebar = () => {
    setShowSidebar(false);
    setSidebarView('main'); // Reset to the main menu when closing
  };

  const handleMouseEnter = () => {
    if (closeDropdownTimeout.current) {
      clearTimeout(closeDropdownTimeout.current);
    }
    setDropdownOpen(true);
  };

  const handleMouseLeave = () => {
    closeDropdownTimeout.current = setTimeout(() => {
      setDropdownOpen(false);
      setTrollsDropdownOpen(false);
      setBeginYearToolsDropdownOpen(false);
    }, 200);
  };

  // Get all unique trolls across all leagues
  const trolls = Array.from(
    new Map(
      data
        .flatMap((league) => league.users)
        .map((user) => [user.user_id, { id: user.user_id, name: user.metadata?.team_name || user.display_name || user.user_id }])
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name));

  const logoImageUrl =
    'https://images.unsplash.com/photo-1627477150479-b7f109c3aaa9?ixlib=rb-4.0.3&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D&auto=format&fit=crop&w=1974&q=80';

  return (
    <>
      {/* Top Navbar for Mobile */}
      <Navbar bg="dark" variant="dark" expand="lg" className="d-lg-none">
        <Container className="d-flex justify-content-between align-items-center">
          <div className="d-flex align-items-center">
            <Button variant="outline-light" onClick={handleShowSidebar} className="me-2">
              ☰
            </Button>
            <Navbar.Brand as={Link} to="/" className="d-flex align-items-center">
              <img
                className="avatar me-2"
                src={logoImageUrl}
                alt="Photo of Walrus"
                style={{ width: 50, height: 50 }}
              />
              <span className="text-white">League of the Trolls</span>
            </Navbar.Brand>
          </div>
        </Container>
      </Navbar>

      {/* Sidebar for Mobile */}
      <Offcanvas show={showSidebar} onHide={handleCloseSidebar} placement="start" className="bg-dark text-white">
        <Offcanvas.Header closeButton closeVariant="white">
          <Offcanvas.Title>
            {sidebarView === 'main' && 'League of the Trolls'}
            {sidebarView === 'seasons' && 'Seasons'}
            {sidebarView === 'trolls' && 'Trolls'}
            {sidebarView === 'begin-year-tools' && 'Begin Year Tools'}
          </Offcanvas.Title>
        </Offcanvas.Header>
        <Offcanvas.Body>
          {/* Main Menu */}
          {sidebarView === 'main' && (
            <Nav className="flex-column fs-4"> {/* fs-4 increases font size */}
              <Nav.Link as={Link} to="/" onClick={handleCloseSidebar}>
                Home
              </Nav.Link>
              <Nav.Link as={Link} to="/league-stats" onClick={handleCloseSidebar}>
                League Stats
              </Nav.Link>
              <Nav.Link as={Link} to="/hall-of-fame" onClick={handleCloseSidebar}>
                Hall of Fame
              </Nav.Link>
              {/* Seasons Menu with Indicator */}
              <Nav.Link
                onClick={() => setSidebarView('seasons')}
                className="d-flex justify-content-between align-items-center cursor-pointer"
              >
                Seasons
                <span>&gt;</span> {/* Simple text indicator */}
              </Nav.Link>
              {/* Trolls Menu with Indicator */}
              <Nav.Link
                onClick={() => setSidebarView('trolls')}
                className="d-flex justify-content-between align-items-center cursor-pointer"
              >
                Trolls
                <span>&gt;</span> {/* Simple text indicator */}
              </Nav.Link>
              <Nav.Link
                onClick={() => setSidebarView('begin-year-tools')}
                className="d-flex justify-content-between align-items-center cursor-pointer"
              >
                Begin Year Tools
                <span>&gt;</span>
              </Nav.Link>
            </Nav>
          )}
          {/* Seasons Submenu */}
          {sidebarView === 'seasons' && (
            <Nav className="flex-column fs-4"> {/* fs-4 applies here too */}
              <Nav.Link onClick={() => setSidebarView('main')} className="cursor-pointer">
                ← Back
              </Nav.Link>
              {data.map((league) => (
                <Nav.Link
                  key={league.league_id}
                  as={Link}
                  to={`/season/${league.season}`}
                  onClick={handleCloseSidebar}
                >
                  Season {league.season}
                </Nav.Link>
              ))}
            </Nav>
          )}
          {/* Trolls Submenu */}
          {sidebarView === 'trolls' && (
            <Nav className="flex-column fs-4">
              <Nav.Link onClick={() => setSidebarView('main')} className="cursor-pointer">
                ← Back
              </Nav.Link>
              {trolls.map((troll) => (
                <Nav.Link
                  key={troll.id}
                  as={Link}
                  to={`/troll/${troll.id}`}
                  onClick={handleCloseSidebar}
                >
                  {troll.name}
                </Nav.Link>
              ))}
            </Nav>
          )}
          {sidebarView === 'begin-year-tools' && (
            <Nav className="flex-column fs-4">
              <Nav.Link onClick={() => setSidebarView('main')} className="cursor-pointer">
                ← Back
              </Nav.Link>
              <Nav.Link as={Link} to="/begin-year-tools/side-bet-selection" onClick={handleCloseSidebar}>
                Side Bet Selection
              </Nav.Link>
              <Nav.Link as={Link} to="/begin-year-tools/super-smash-bros" onClick={handleCloseSidebar}>
                Super Smash Bros
              </Nav.Link>
              <Nav.Link as={Link} to="/begin-year-tools/post-draft-rankings" onClick={handleCloseSidebar}>
                Post Draft Rankings
              </Nav.Link>
              <Nav.Link as={Link} to="/begin-year-tools/keeping-receipts" onClick={handleCloseSidebar}>
                Keeping Receipts
              </Nav.Link>
            </Nav>
          )}
        </Offcanvas.Body>
      </Offcanvas>

      {/* Full Navbar for Large Screens */}
      <Navbar bg="dark" variant="dark" expand="lg" className="d-none d-lg-flex">
        <Container>
          <Navbar.Brand as={Link} to="/">
            <img
              className="avatar"
              src={logoImageUrl}
              alt="Photo of Walrus"
              style={{ width: 50, height: 50 }}
            />{' '}
            League of the Trolls
          </Navbar.Brand>
          <Nav className="me-auto">
            <Nav.Link as={Link} to="/">
              Home
            </Nav.Link>
            <Nav.Link as={Link} to="/league-stats">
              League Stats
            </Nav.Link>
            <Nav.Link as={Link} to="/hall-of-fame">
              Hall of Fame
            </Nav.Link>
            {/* Hover-based Dropdown for Large Screens - Seasons */}
            <NavDropdown
              title="Seasons"
              id="basic-nav-dropdown"
              show={isDropdownOpen}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              {data.map((league) => (
                <NavDropdown.Item key={league.league_id} as={Link} to={`/season/${league.season}`}>
                  Season {league.season}
                </NavDropdown.Item>
              ))}
            </NavDropdown>
            {/* Hover-based Dropdown for Large Screens - Trolls */}
            <NavDropdown
              title="Trolls"
              id="trolls-nav-dropdown"
              show={isTrollsDropdownOpen}
              onMouseEnter={() => {
                if (closeDropdownTimeout.current) {
                  clearTimeout(closeDropdownTimeout.current);
                }
                setTrollsDropdownOpen(true);
              }}
              onMouseLeave={handleMouseLeave}
            >
              {trolls.map((troll) => (
                <NavDropdown.Item key={troll.id} as={Link} to={`/troll/${troll.id}`}>
                  {troll.name}
                </NavDropdown.Item>
              ))}
            </NavDropdown>
            <NavDropdown
              title="Begin Year Tools"
              id="begin-year-tools-nav-dropdown"
              show={isBeginYearToolsDropdownOpen}
              onMouseEnter={() => {
                if (closeDropdownTimeout.current) {
                  clearTimeout(closeDropdownTimeout.current);
                }
                setBeginYearToolsDropdownOpen(true);
              }}
              onMouseLeave={handleMouseLeave}
            >
              <NavDropdown.Item as={Link} to="/begin-year-tools/side-bet-selection">
                Side Bet Selection
              </NavDropdown.Item>
              <NavDropdown.Item as={Link} to="/begin-year-tools/super-smash-bros">
                Super Smash Bros
              </NavDropdown.Item>
              <NavDropdown.Item as={Link} to="/begin-year-tools/post-draft-rankings">
                Post Draft Rankings
              </NavDropdown.Item>
              <NavDropdown.Item as={Link} to="/begin-year-tools/keeping-receipts">
                Keeping Receipts
              </NavDropdown.Item>
            </NavDropdown>
          </Nav>
        </Container>
      </Navbar>
    </>
  );
};

export default WebsiteNavBar;
