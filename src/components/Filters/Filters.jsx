import PositionFilter from "./PositionFilter";
import TeamFilter from "./TeamFilter";
import SeasonFilter from "./SeasonFilter";
import ZScoreFilter from "./ZScoreFilter";
import StatsPerGameFilter from "./StatsPerGameFilter";
import MinGamesFilter from "./MinGamesFilter";
import PlayerSearchFilter from "./PlayerSearchFilter";
import CompareSelectedFilter from "./CompareSelectedFilter";
import { Nav, Navbar, Row } from "react-bootstrap";
import SumSeasonsFilter from "./SumSeasonsFilter";
import AgeFilter from "./AgeFilter";

const Filters = () => {
  return (
    <Navbar expand="sm">
      <Navbar.Toggle aria-controls="navbar-nav" />
      <Navbar.Collapse id="navbar-nav">
        <Nav className="me-auto">
          <Row className="my-2 filter-row">
            <SeasonFilter />
            <SumSeasonsFilter />
            <PositionFilter />
            <TeamFilter />
            <AgeFilter />
            <MinGamesFilter />
            <PlayerSearchFilter />
            <StatsPerGameFilter />
            <CompareSelectedFilter />
            <ZScoreFilter />
          </Row>
        </Nav>
      </Navbar.Collapse>
    </Navbar>
  );
};

export default Filters;
